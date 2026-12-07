import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { MAX_GIFT_QUANTITY, type RoomGiftOrder } from "../gift.api";
import { GIFT_FLIGHT_LIFETIME_MS, type GiftPoint } from "../gift-trajectory";
import { GiftAnimation } from "./GiftAnimation";
import { SvgaGiftAnimation } from "./SvgaGiftAnimation";
import { VapPropPlayer } from "@/shared/ui/VapPropPlayer";
import type { ChannelMount } from "@/features/channel/channel-entry-effects";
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
  blockGiftAnimation?: boolean;
  blockGiftTrajectory?: boolean;
  mounts?: ChannelMount[];
  onMountFinished?: (id: string) => void;
  previewEntries?: RoomGiftPlaybackEntry[];
  preparedGift?: RoomGiftOrder["gift"];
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

type GiftRound = { entry: RoomGiftPlaybackEntry; batchId: string; index: number; count: number; preview: boolean };

function rememberRound(previous: ReadonlyMap<string, number>, id: string, index: number) {
  const next = new Map(previous).set(id, index);
  if (next.size > 512) {
    const oldest = next.keys().next().value;
    if (oldest !== undefined) {
      next.delete(oldest);
    }
  }
  return next;
}

/** 每笔订单只挂载当前一轮，上一轮的素材与弹道均结束后才播放下一个礼物。 */
export function RoomGiftPlayback(props: Props) {
  const { entries, previewEntries, previewedIds, previewedEffectIds, onPreviewStarted, onPreviewEffectFinished, onPreviewFinished, onFinished, blockGiftAnimation } = props;
  const [rounds, setRounds] = useState<ReadonlyMap<string, number>>(() => new Map());
  const completed = useRef<ReadonlyMap<string, number>>(new Map());
  const flown = useRef<ReadonlyMap<string, number>>(new Map());
  const playback = useMemo(() => {
    const toRound = (entry: RoomGiftPlaybackEntry, preview: boolean): GiftRound => {
      const order = blockGiftAnimation ? { ...entry.order, gift: { ...entry.order.gift, mobileAnimationUrl: undefined } } : entry.order;
      const index = rounds.get(order.id) ?? 0;
      const count = Number.isSafeInteger(order.quantity) && order.quantity > 0 ? Math.min(order.quantity, MAX_GIFT_QUANTITY) : 1;
      return {
        batchId: order.id, index, count, preview,
        entry: { ...entry, order: { ...order, id: index === 0 ? order.id : `${order.id}:round:${index}`, quantity: 1 } },
      };
    };
    const previews = (previewEntries ?? []).map((entry) => toRound(entry, true));
    const previewIds = new Set(previews.map(({ batchId }) => batchId));
    // 服务端确认与本机预览共用一份进度，不能另外排出同一批次的播放次数。
    const confirmed = entries.filter(({ order }) => !previewIds.has(order.id)).map((entry) => toRound(entry, false));
    const all = [...previews, ...confirmed];
    const mapIds = (ids?: ReadonlySet<string>) => new Set(all.filter(({ batchId }) => ids?.has(batchId)).map(({ entry }) => entry.order.id));
    return {
      byId: new Map(all.map((round) => [round.entry.order.id, round])),
      previews: previews.map(({ entry }) => entry), entries: confirmed.map(({ entry }) => entry),
      previewedIds: mapIds(previewedIds), previewedEffectIds: mapIds(previewedEffectIds),
    };
  }, [blockGiftAnimation, entries, previewEntries, previewedEffectIds, previewedIds, rounds]);

  const finishRound = useCallback((id: string) => {
    const round = playback.byId.get(id);
    if (!round) {
      return;
    }
    const { batchId, index, count, preview } = round;
    const completionKey = `${preview ? "preview" : "confirmed"}:${batchId}`;
    if ((completed.current.get(completionKey) ?? -1) >= index) {
      return;
    }
    completed.current = rememberRound(completed.current, completionKey, index);
    // 特效完成记录覆盖整笔数量；无素材又无弹道时整笔直接完成，避免空转数百轮。
    const previewCompleted = !preview && previewedEffectIds?.has(batchId);
    const hasVisual = Boolean(round.entry.order.gift.mobileAnimationUrl) || flown.current.get(batchId) === index;
    if (index + 1 < count && !previewCompleted && hasVisual) {
      setRounds((current) => rememberRound(current, batchId, index + 1));
    } else if (preview) {
      if (!round.entry.order.gift.mobileAnimationUrl) {
        onPreviewEffectFinished?.(batchId);
      }
      onPreviewFinished?.(batchId);
    } else {
      onFinished(batchId);
    }
  }, [onFinished, onPreviewEffectFinished, onPreviewFinished, playback, previewedEffectIds]);
  const markStarted = useCallback((id: string) => {
    const round = playback.byId.get(id);
    if (round) {
      flown.current = rememberRound(flown.current, round.batchId, round.index);
      onPreviewStarted?.(round.batchId);
    }
  }, [onPreviewStarted, playback]);
  const markEffectFinished = useCallback((id: string) => {
    const round = playback.byId.get(id);
    if (round && round.index + 1 === round.count) {
      onPreviewEffectFinished?.(round.batchId);
    }
  }, [onPreviewEffectFinished, playback]);

  return <RoomGiftPlaybackRound {...props}
    entries={playback.entries} previewEntries={playback.previews}
    previewedIds={playback.previewedIds} previewedEffectIds={playback.previewedEffectIds}
    onPreviewStarted={markStarted} onPreviewEffectFinished={markEffectFinished}
    onPreviewFinished={onPreviewFinished ? finishRound : undefined} onFinished={finishRound}
  />;
}

function RoomGiftPlaybackRound({ entries, mounts, onMountFinished, previewEntries, preparedGift, previewedIds, previewedEffectIds, onPreviewStarted, onPreviewEffectFinished, onPreviewFinished, scene, viewport, onFinished, blockGiftAnimation, blockGiftTrajectory, ...props }: Props) {
  const [finishedEffects, setFinishedEffects] = useState<ReadonlySet<string>>(() => new Set());
  const [effectPlayback, setEffectPlayback] = useState<{ id: string; started: boolean }>();
  const effectQueue = [...(previewEntries ?? []), ...entries].filter(({ order }) => (
    Boolean(order.gift.mobileAnimationUrl) && !finishedEffects.has(order.id) && !previewedEffectIds?.has(order.id)
  ));
  // 回包及 IM 回声不能替换正在播放的预览，也不能打断其他订单的舞台。
  const selectedMount = mounts?.find((item) => item.id === effectPlayback?.id);
  const selectedGift = effectQueue.find(({ order }) => order.id === effectPlayback?.id)?.order;
  const nextGift = effectQueue[0]?.order;
  const nextMount = mounts?.[0];
  const nextIsMount = Boolean(nextMount && (!nextGift || nextMount.sentAt <= nextGift.sentAt));
  const mount = selectedMount ?? (!selectedGift && nextIsMount ? nextMount : undefined);
  const playing = selectedGift ?? (!mount ? nextGift : undefined);
  const playingId = mount?.id ?? playing?.id;
  const currentGift = playing?.gift ?? (!mount && !blockGiftAnimation ? preparedGift : undefined);
  const stageGift = currentGift ? { ...currentGift, iconUrl: currentGift.iconUrl || currentGift.staticResourceUrl,
    id: playing?.id ?? `prepare:${currentGift.giftId}` } : undefined;
  if (playingId !== effectPlayback?.id) {
    setEffectPlayback(playingId ? { id: playingId, started: false } : undefined);
  }
  const startEffect = useCallback(() => {
    setEffectPlayback((current) => current && current.id === playingId && !current.started ? { ...current, started: true } : current);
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
    // 无动画资源不进入中央队列，仅保留原有的收礼头像弹道。
    Boolean(order.gift.mobileAnimationUrl) && !effectFinished(order) && !(effectPlayback?.id === order.id && effectPlayback.started)
  );
  return (
    <>
      {onPreviewFinished ? previewEntries?.map((entry) => (
        <GiftFlightLayer
          key={`preview:${entry.order.id}`} entry={entry} effectFinished={effectFinished(entry.order)}
          waitForEffect={waitForEffect(entry.order)} skipFlight={blockGiftTrajectory} onStarted={onPreviewStarted} onFinished={onPreviewFinished} {...props}
        />
      )) : null}
      {entries.map((entry) => (
        <GiftFlightLayer
          key={entry.order.id}
          entry={entry}
          effectFinished={effectFinished(entry.order)}
          waitForEffect={waitForEffect(entry.order)}
          skipFlight={blockGiftTrajectory || previewedIds?.has(entry.order.id)}
          waitForPreview={previewEntries?.some(({ order }) => order.id === entry.order.id)}
          onStarted={onPreviewStarted}
          onFinished={finishGift}
          {...props}
        />
      ))}
      {mount?.animationUrl ? (
        <View pointerEvents="none" style={[styles.stage, { top: viewport.top, height: 220, alignItems: "center", justifyContent: "center" }]}>
          <MountPlayback key={mount.id} id={mount.id} url={mount.animationUrl} vap={mount.animationType === "VAP"} onFinished={onMountFinished} />
        </View>
      ) : null}
      {stageGift ? (
        <View pointerEvents="box-none" style={[styles.stage, viewport]}>
          <GiftAnimation gift={stageGift} active={Boolean(playing)} scene={scene} onStarted={startEffect} onFinished={finishEffect} />
        </View>
      ) : null}
    </>
  );
}

function MountPlayback({ id, url, vap, onFinished }: { id: string; url: string; vap: boolean; onFinished?: (id: string) => void }) {
  const callback = useRef(onFinished);
  useEffect(() => { callback.current = onFinished; }, [onFinished]);
  useEffect(() => {
    const timer = setTimeout(() => callback.current?.(id), 45_000);
    return () => clearTimeout(timer);
  }, [id]);
  const finish = useCallback(() => callback.current?.(id), [id]);
  if (vap) {
    return <VapPropPlayer source={url} loops={1} style={StyleSheet.absoluteFill} onFinished={finish} onError={finish} />;
  }
  return <SvgaGiftAnimation url={url} playbackId={id} fillViewport onFinished={finish} onUnavailable={finish} />;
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
      // 本轮素材首帧开始后，所有麦上目标同时飞行；批次数量由上层逐轮调度。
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
  stage: { position: "absolute", left: 0, right: 0, zIndex: 8 },
});
