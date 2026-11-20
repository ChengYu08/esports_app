import { Image } from "expo-image";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { Animated, Easing, StyleSheet, View, type ViewStyle } from "react-native";

import type { MockRoomGiftOrder } from "../gift.mock";
import { MockGiftAnimation, StaticGiftEffect } from "./MockGiftAnimation";

const FLIGHT_MS = 900;
const AFTER_ANIMATION_MS = 200;
const HALO_MS = 400;

type Point = { x: number; y: number };
type Flight = { from: Point; to: Point; userId: string };
export type RoomGiftPlaybackEntry = {
  order: MockRoomGiftOrder;
  origin: Promise<Point | null>;
};

export function measureGiftPoint(view: View | null, center = true): Promise<Point | null> {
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
  preload: boolean;
  scene: "channel-room" | "voice-room";
  viewport: Pick<ViewStyle, "top" | "bottom" | "height">;
  senderId: string;
  getSeat: (userId: string) => View | undefined;
  micRecipientIds: ReadonlySet<string>;
  giftButtonRef: RefObject<View | null>;
  panelVisible: boolean;
  onFinished: (id: string) => void;
};

export function RoomGiftPlayback({ entries, preload, scene, viewport, onFinished, ...props }: Props) {
  const [finishedEffects, setFinishedEffects] = useState<ReadonlySet<string>>(() => new Set());
  const playing = entries.find(({ order }) => order.gift.mockAnimationSize && !finishedEffects.has(order.id))?.order;
  const playingId = playing?.id;
  const finishEffect = useCallback(() => {
    if (playingId) {
      setFinishedEffects((finished) => new Set(finished).add(playingId));
    }
  }, [playingId]);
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
  return (
    <>
      {entries.map((entry) => (
        !entry.order.gift.mockAnimationSize || finishedEffects.has(entry.order.id) ? (
          <GiftFlightLayer key={entry.order.id} entry={entry} viewport={viewport} onFinished={finishGift} {...props} />
        ) : null
      ))}
      {preload || playing ? (
        <View pointerEvents="box-none" style={[styles.stage, viewport]}>
          <MockGiftAnimation gift={playing ? { ...playing.gift, id: playing.id } : null} preload={preload} scene={scene} onFinished={finishEffect} />
        </View>
      ) : null}
    </>
  );
}

function GiftFlightLayer({
  entry, viewport, senderId, getSeat, micRecipientIds, giftButtonRef, panelVisible, onFinished,
}: Omit<Props, "entries" | "preload" | "scene"> & { entry: RoomGiftPlaybackEntry }) {
  const { order } = entry;
  const root = useRef<View>(null);
  const hasAnimation = Boolean(order.gift.mockAnimationSize);
  const [effectFinished, setEffectFinished] = useState(hasAnimation);
  const [flightFinished, setFlightFinished] = useState(order.sender.userId !== senderId);
  const [flight, setFlight] = useState<Flight | null>(null);
  const finishLightEffect = useCallback(() => setEffectFinished(true), []);
  const measureFlight = useEffectEvent(async (userId: string) => {
    const seat = getSeat(userId);
    if (!seat) {
      return null;
    }
    const [from, to, offset] = await Promise.all([
      panelVisible
        ? entry.origin.then((origin) => origin ?? measureGiftPoint(giftButtonRef.current))
        : measureGiftPoint(giftButtonRef.current).then((origin) => origin ?? entry.origin),
      measureGiftPoint(seat),
      measureGiftPoint(root.current, false),
    ]);
    if (!from || !to || !offset || getSeat(userId) !== seat) {
      return null;
    }
    const relative = (point: Point) => ({ x: point.x - offset.x, y: point.y - offset.y });
    return { from: relative(from), to: relative(to), userId };
  });

  useEffect(() => {
    if (!effectFinished || !flightFinished) {
      return;
    }
    onFinished(order.id);
  }, [effectFinished, flightFinished, onFinished, order.id]);

  useEffect(() => {
    if (order.sender.userId !== senderId) {
      return;
    }
    let active = true;
    let recipientIndex = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function nextRecipient() {
      const recipient = order.recipients[recipientIndex++];
      if (!recipient) {
        setFlight(null);
        setFlightFinished(true);
        return;
      }
      const points = await measureFlight(recipient.userId);
      if (!active) {
        return;
      }
      if (points) {
        setFlight(points);
        timer = setTimeout(nextRecipient, FLIGHT_MS + HALO_MS);
        return;
      }
      nextRecipient();
    }
    timer = setTimeout(nextRecipient, hasAnimation ? AFTER_ANIMATION_MS : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [hasAnimation, order.recipients, order.sender.userId, senderId]);

  return (
    <View ref={root} collapsable={false} pointerEvents="box-none" style={styles.overlay}>
      {flight && micRecipientIds.has(flight.userId) ? <FlyingGift key={flight.userId} flight={flight} gift={order.gift} /> : null}
      {!effectFinished ? (
        <View pointerEvents="none" style={[styles.lightStage, viewport]}>
          <StaticGiftEffect gift={{ ...order.gift, id: order.id }} onFinished={finishLightEffect} />
        </View>
      ) : null}
    </View>
  );
}

function FlyingGift({ flight, gift }: { flight: Flight; gift: MockRoomGiftOrder["gift"] }) {
  const [travel] = useState(() => new Animated.Value(0));
  const [halo] = useState(() => new Animated.Value(0));
  const { from, to } = flight;
  const midX = (from.x + to.x) / 2 + 28;
  const midY = (from.y + to.y) / 2 - 38;

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.timing(travel, { toValue: 1, duration: FLIGHT_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false }),
      Animated.timing(halo, { toValue: 1, duration: HALO_MS, useNativeDriver: true, isInteraction: false }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [halo, travel]);

  function translate(offset: number, delay: number) {
    return [
      { translateX: travel.interpolate({ inputRange: [delay, 0.5, 1], outputRange: [from.x - offset, midX - offset, to.x - offset], extrapolate: "clamp" }) },
      { translateY: travel.interpolate({ inputRange: [delay, 0.5, 1], outputRange: [from.y - offset, midY - offset, to.y - offset], extrapolate: "clamp" }) },
    ];
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {[0.24, 0.16, 0.08].map((delay, index) => (
        <Animated.View key={delay} style={[styles.spark, {
          opacity: travel.interpolate({ inputRange: [0, delay, 0.5, 1], outputRange: [0, 0, 0.34 + index * 0.2, 0] }),
          transform: translate(4, delay),
        }]} />
      ))}
      <Animated.View style={[styles.flying, {
        opacity: travel.interpolate({ inputRange: [0, 0.88, 1], outputRange: [1, 1, 0] }),
        transform: translate(18, 0),
      }]}>
        <Image source={gift.iconAsset ?? gift.iconUrl} style={styles.picture} contentFit="contain" />
      </Animated.View>
      <Animated.View style={[styles.halo, {
        left: to.x - 20, top: to.y - 20,
        opacity: halo.interpolate({ inputRange: [0, 0.14, 1], outputRange: [0, 1, 0] }),
        transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.48] }) }],
      }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 5 },
  stage: { position: "absolute", left: 0, right: 0, zIndex: 6 },
  lightStage: { position: "absolute", left: 0, right: 0, justifyContent: "center", alignItems: "center" },
  flying: { position: "absolute", top: 0, left: 0 },
  picture: { width: 36, height: 36 },
  spark: { position: "absolute", top: 0, left: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: "#FFD269" },
  halo: { position: "absolute", width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: "#FFD878", backgroundColor: "#FFE9A321" },
});
