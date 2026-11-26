import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import {
  GIFT_ARRIVAL_MS, GIFT_FLIGHT_MS, GIFT_FLIGHT_STEPS, GIFT_HALO_COUNT, GIFT_HALO_MS,
  GIFT_HALO_OFFSET, GIFT_HALO_SIZE, GIFT_HALO_STAGGER_MS, GIFT_HALO_START_MS,
  giftFlightPoints, giftHaloDirection, type GiftPoint,
} from "../gift-trajectory";

export function RoomGiftFlight({ from, to, imageUrl }: { from: GiftPoint; to: GiftPoint; imageUrl: string }) {
  const [travel] = useState(() => new Animated.Value(0));
  const [arrival] = useState(() => new Animated.Value(0));
  const [halos] = useState(() => Array.from({ length: GIFT_HALO_COUNT }, () => new Animated.Value(0)));
  const points = giftFlightPoints(from, to);

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(travel, { toValue: 1, duration: GIFT_FLIGHT_MS, easing: Easing.linear, useNativeDriver: true, isInteraction: false }),
      Animated.timing(arrival, { toValue: 1, duration: GIFT_ARRIVAL_MS, easing: Easing.linear, useNativeDriver: true, isInteraction: false }),
      ...halos.map((halo, index) => Animated.sequence([0.34, 0.72, 1].map((toValue, phase) => {
        const previous = [0, 0.34, 0.72][phase];
        return Animated.timing(halo, {
          toValue, duration: Math.round((toValue - previous) * GIFT_HALO_MS),
          delay: phase === 0 ? GIFT_HALO_START_MS + index * GIFT_HALO_STAGGER_MS : 0,
          // CSS 的 ease-out 作用于每一段关键帧，逐段执行才能保持同样的散开节奏。
          easing: Easing.bezier(0, 0, 0.58, 1), useNativeDriver: true, isInteraction: false,
        });
      }))),
    ]);
    animation.start();
    return () => animation.stop();
  }, [arrival, halos, travel]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.mover, { transform: [
        { translateX: travel.interpolate({ inputRange: GIFT_FLIGHT_STEPS, outputRange: points.map(({ x }) => x), extrapolate: "clamp" }) },
        { translateY: travel.interpolate({ inputRange: GIFT_FLIGHT_STEPS, outputRange: points.map(({ y }) => y), extrapolate: "clamp" }) },
      ] }]}>
        <Animated.View style={[styles.main, {
          opacity: arrival.interpolate({ inputRange: [0, 0.06, 0.67, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ scale: arrival.interpolate({ inputRange: [0, 0.06, 0.67, 1], outputRange: [0.5, 0.6, 1, 1.72] }) }],
        }]}>
          <Image source={imageUrl} style={styles.picture} contentFit="contain" />
        </Animated.View>
      </Animated.View>
      {halos.map((halo, index) => {
        const direction = giftHaloDirection(index);
        const spread = [0, GIFT_HALO_OFFSET, GIFT_HALO_OFFSET, GIFT_HALO_OFFSET + 3];
        return (
          <Animated.View key={index} style={[styles.halo, {
            left: to.x - GIFT_HALO_SIZE / 2, top: to.y - GIFT_HALO_SIZE / 2,
            opacity: halo.interpolate({ inputRange: [0, 0.34, 0.72, 1], outputRange: [0, 0.78, 0.58, 0] }),
            transform: [
              { translateX: halo.interpolate({ inputRange: [0, 0.34, 0.72, 1], outputRange: spread.map((radius) => radius * direction.x) }) },
              { translateY: halo.interpolate({ inputRange: [0, 0.34, 0.72, 1], outputRange: spread.map((radius) => radius * direction.y) }) },
              { rotate: "5deg" },
              { scale: halo.interpolate({ inputRange: [0, 0.34, 0.72, 1], outputRange: [0.2, 1, 1, 1.12] }) },
            ],
          }]}>
            <Image source={imageUrl} style={StyleSheet.absoluteFill} contentFit="contain" />
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  mover: { position: "absolute", top: 0, left: 0, width: 0, height: 0 },
  main: { position: "absolute", left: -34, top: -34, shadowColor: "#000000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.28, shadowRadius: 8 },
  picture: { width: 68, height: 68 },
  halo: {
    position: "absolute", width: GIFT_HALO_SIZE, height: GIFT_HALO_SIZE,
    shadowColor: "#000000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4,
  },
});
