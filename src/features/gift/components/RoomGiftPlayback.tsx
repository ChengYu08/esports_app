import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import type { RoomGiftOrder } from "../gift.api";
import { GIFT_FLIGHT_LIFETIME_MS, type GiftPoint } from "../gift-trajectory";
import { GiftAnimation } from "./GiftAnimation";
import { RoomGiftFlight } from "./RoomGiftFlight";

type Flight = { from: GiftPoint; to: GiftPoint; userId: string };
export type RoomGiftPlaybackEntry = {
  order: RoomGiftOrder;
  origin: Promise<GiftPoint | null>;
};

export function measureGiftPoint(view: View | null, center = true): Promise<GiftPoint | null> {
  if (!view) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(null), 100);
    view.measureInWindow((x, y, width, height) => {
      clearTimeout(timeout);
      resolve(width > 0 && height > 0 ? { x: x + (center ? width / 2 : 0), y: y + (center ? height / 2 : 0) } : null);
    });
  });
}

type Props = {
  entries: RoomGiftPlaybackEntry[];
  previewEntries?: RoomGiftPlaybackEntry[];
  previewedIds?: ReadonlySet<string>;
  previewedEffectIds?: ReadonlySet<string>;
  onPreviewStarted?: (id: string) => void;
  onPreviewEffectFinished?: (id: string) => void;
  onPreviewFinished?: (id: string) => void;
  scene: "channel-room" | "voice-room";
  viewport: Pick<ViewStyle, "top" | "bottom" | "height">;
  senderId: string;
  getSeat: (userId: string) => View | undefined;
  micRecipientIds: ReadonlySet<string>;
  giftButtonRef: RefObject<View | null>;
  panelVisible: boolean;
  onFinished: (id: string) => void;
};

export function RoomGiftPlayback({ entries, previewEntries, previewedIds, previewedEffectIds, onPreviewStarted, onPreviewEffectFinished, onPreviewFinished, scene, viewport, onFinished, ...props }: Props) {
  const [finishedEffects, setFinishedEffects] = useState<ReadonlySet<string>>(() => new Set());
  const [effectPlayback, setEffectPlayback] = useState<{ id: string; started: boolean }>();
  const effectQueue = [...(previewEntries ?? []), ...entries].filter(({ order }) => (
    order.gift.mobileAnimationUrl && !finishedEffects.has(order.id) && !previewedEffectIds?.has(order.id)
  ));
  // 回包及 IM 回声不能替换正在播放的预览，也不能打断其他订单的舞台。
  const playing = (effectQueue.find(({ order }) => order.id === effectPlayback?.id) ?? effectQueue[0])?.order;
  const playingId = playing?.id;
  if (playingId !== effectPlayback?.id) {
    setEffectPlayback(playingId ? { id: playingId, started: false } : undefined);
  }
  const startEffect = useCallback(() => {
    setEffectPlayback((current) => current?.id === playingId && !current.started ? { ...current, started: true } : current);
  }, [playingId]);
  const finishEffect = useCallback(() => {
    if (playingId) {
      setFinishedEffects((finished) => {
        const next = new Set(finished).add(playingId);
        // 未收到确认的已结束预览也必须有界，避免连续失败后累积历史。
        if (next.size > 256) {
          const oldest = next.values().next().value;
          if (oldest !== undefined) {
            next.delete(oldest);
          }
        }
        return next;
      });
      if (previewEntries?.some(({ order }) => order.id === playingId)) {
        onPreviewEffectFinished?.(playingId);
      }
    }
  }, [onPreviewEffectFinished, playingId, previewEntries]);
  const finishGift = useCallback((id: string) => {
    setFinishedEffects((finished) => {
      if (!finished.has(id)) {
        return finished;
      }
      const next = new Set(finished);
      next.delete(id);
      return next;
    });
    onFinished(id);
  }, [onFinished]);
  const effectFinished = (order: RoomGiftOrder) => (
    !order.gift.mobileAnimationUrl || finishedEffects.has(order.id) || Boolean(previewedEffectIds?.has(order.id))
  );
  const waitForEffect = (order: RoomGiftOrder) => (
    !effectFinished(order) && !(effectPlayback?.id === order.id && effectPlayback.started)
  );
  return (
    <>
      {onPreviewFinished ? previewEntries?.map((entry) => (
        <GiftFlightLayer
          key={`preview:${entry.order.id}`} entry={entry} effectFinished={effectFinished(entry.order)}
          waitForEffect={waitForEffect(entry.order)} onStarted={onPreviewStarted} onFinished={onPreviewFinished} {...props}
        />
      )) : null}
      {entries.map((entry) => (
        <GiftFlightLayer
          key={entry.order.id}
          entry={entry}
          effectFinished={effectFinished(entry.order)}
          waitForEffect={waitForEffect(entry.order)}
          skipFlight={previewedIds?.has(entry.order.id)}
          waitForPreview={previewEntries?.some(({ order }) => order.id === entry.order.id)}
          onFinished={finishGift}
          {...props}
        />
      ))}
      {playing ? (
        <View pointerEvents="box-none" style={[styles.stage, viewport]}>
          <GiftAnimation gift={{ ...playing.gift, id: playing.id }} scene={scene} onStarted={startEffect} onFinished={finishEffect} />
        </View>
      ) : null}
    </>
  );
}

function GiftFlightLayer({
  entry, effectFinished, skipFlight = false, waitForPreview = false, waitForEffect = false, onStarted, senderId, getSeat, micRecipientIds, giftButtonRef, panelVisible, onFinished,
}: Pick<Props, "senderId" | "getSeat" | "micRecipientIds" | "giftButtonRef" | "panelVisible" | "onFinished"> & {
  entry: RoomGiftPlaybackEntry; effectFinished: boolean; skipFlight?: boolean; waitForPreview?: boolean; waitForEffect?: boolean; onStarted?: (id: string) => void;
}) {
  const { order } = entry;
  const root = useRef<View>(null);
  const [finishedFlying, setFlightFinished] = useState(order.sender.userId !== senderId);
  const flightFinished = skipFlight || finishedFlying;
  const [flights, setFlights] = useState<Flight[]>([]);
  const imageUrl = order.gift.iconUrl || order.gift.staticResourceUrl;
  const measureFlights = useEffectEvent(async (): Promise<Flight[] | null> => {
    if (!imageUrl) {
      return [];
    }
    const targets = [...new Set(order.recipients.map(({ userId }) => userId))]
      .filter((userId) => micRecipientIds.has(userId))
      .flatMap((userId) => {
        const seat = getSeat(userId);
        return seat ? [{ userId, seat }] : [];
      });
    if (!targets.length) {
      return [];
    }
    const [from, offset, seats] = await Promise.all([
      panelVisible
        ? entry.origin.then((origin) => origin ?? measureGiftPoint(giftButtonRef.current))
        : measureGiftPoint(giftButtonRef.current).then((origin) => origin ?? entry.origin),
      measureGiftPoint(root.current, false),
      Promise.all(targets.map(async ({ userId, seat }) => ({ userId, seat, to: await measureGiftPoint(seat) }))),
    ]);
    if (!from || !offset) {
      return null;
    }
    if (seats.every(({ to }) => !to)) {
      return null;
    }
    const relative = (point: GiftPoint) => ({ x: point.x - offset.x, y: point.y - offset.y });
    return seats.flatMap(({ userId, seat, to }) => to && getSeat(userId) === seat && micRecipientIds.has(userId)
      ? [{ from: relative(from), to: relative(to), userId }] : []);
  });

  useEffect(() => {
    if (flights.length > 0) {
      onStarted?.(order.id);
    }
  }, [flights.length, onStarted, order.id]);

  useEffect(() => {
    if (!effectFinished || !flightFinished) {
      return;
    }
    onFinished(order.id);
  }, [effectFinished, flightFinished, onFinished, order.id]);

  useLayoutEffect(() => {
    if (skipFlight || waitForPreview || waitForEffect || order.sender.userId !== senderId) {
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function startFlights(attempt = 0) {
      const next = await measureFlights();
      if (!active) {
        return;
      }
      // 刚挂载的原生节点可能尚未给出尺寸，短暂重试，不能把未播放误记成已播放。
      if (next === null && attempt < 3) {
        timer = setTimeout(() => { startFlights(attempt + 1); }, 50);
        return;
      }
      if (!next?.length) {
        setFlightFinished(true);
        return;
      }
      // 素材首帧开始后，同笔所有麦上目标同时飞行，不等播放完成、不按数量重复轨迹。
      setFlights(next);
      timer = setTimeout(() => {
        setFlights([]);
        setFlightFinished(true);
      }, GIFT_FLIGHT_LIFETIME_MS);
    }
    startFlights();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [order.sender.userId, senderId, skipFlight, waitForPreview, waitForEffect]);

  return (
    <View ref={root} collapsable={false} pointerEvents="box-none" style={styles.overlay}>
      {imageUrl && !skipFlight ? flights.filter(({ userId }) => micRecipientIds.has(userId)).map((flight) => (
        <RoomGiftFlight key={flight.userId} from={flight.from} to={flight.to} imageUrl={imageUrl} />
      )) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 7 },
  stage: { position: "absolute", left: 0, right: 0, zIndex: 6 },
});
