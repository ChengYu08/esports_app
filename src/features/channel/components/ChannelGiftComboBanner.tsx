import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Text as SvgText } from "react-native-svg";

import { GIFT_COMBO_MS, type ChannelGiftCombo } from "../channel-gift-feedback";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const sparks = [
  { x: -25, y: -19, color: "#FFE9A6" },
  { x: 18, y: -23, color: "#FFF" },
  { x: -19, y: 20, color: "#FF7EAC" },
  { x: 27, y: 16, color: "#FFE9A6" },
];

export function ChannelGiftComboBanner({ combo }: { combo: ChannelGiftCombo }) {
  const { width } = useWindowDimensions();
  const [entrance] = useState(() => new Animated.Value(0));
  const [lifetime] = useState(() => new Animated.Value(1));
  const [impact] = useState(() => new Animated.Value(1));
  const count = `×${combo.quantity}`;
  const countWidth = count.length * 14 + 12;
  const peakScale = count.length > 5 ? 1.3 : 1.55;

  useEffect(() => {
    const animation = Animated.spring(entrance, {
      toValue: 1, stiffness: 260, damping: 22, mass: 0.8, useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [entrance]);

  useEffect(() => {
    const remaining = Math.max(0, GIFT_COMBO_MS - Math.max(0, Date.now() - combo.updatedAt));
    lifetime.setValue(remaining / GIFT_COMBO_MS);
    const animation = Animated.timing(lifetime, {
      toValue: 0, duration: remaining, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [combo.updatedAt, lifetime]);

  useEffect(() => {
    // 快速续送时打断旧节拍，最新数字直接弹出；数字、礼物和光效共用原生动画进度。
    impact.setValue(0);
    const animation = Animated.timing(impact, {
      toValue: 1, duration: 480, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [combo.quantity, impact]);

  return (
    <Animated.View
      testID={`channel-gift-combo-${combo.id}`}
      style={[styles.host, {
        opacity: entrance.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 1, 1], extrapolate: "clamp" }),
        transform: [{ translateX: entrance.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }],
      }]}
    >
      <Animated.View style={[styles.content, {
        opacity: lifetime.interpolate({ inputRange: [0, 0.09, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateX: lifetime.interpolate({ inputRange: [0, 0.09, 1], outputRange: [42, 0, 0] }) },
          { translateY: lifetime.interpolate({ inputRange: [0, 0.09, 1], outputRange: [-5, 0, 0] }) },
        ],
      }]}>
        <View style={styles.backgroundClip}>
          <LinearGradient
            colors={["#406F8DE0", "#2E435EB3", "#232D4600"]}
            locations={[0, 0.65, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View style={[styles.shine, {
            opacity: impact.interpolate({ inputRange: [0, 0.1, 0.65, 1], outputRange: [0, 0.65, 0.3, 0] }),
            transform: [
              { translateX: impact.interpolate({ inputRange: [0, 1], outputRange: [-64, width] }) },
              { skewX: "-18deg" },
            ],
          }]}>
            <LinearGradient colors={["#FFFFFF00", "#D5F5FFB3", "#FFFFFF00"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
        </View>
        <View style={styles.progressTrack}>
          <Animated.View testID="channel-gift-combo-progress" style={[styles.progressFill, {
            transform: [{ scaleX: lifetime }],
          }]} />
        </View>
        <Image source={combo.sender.avatar ? { uri: combo.sender.avatar } : defaultAvatar} style={styles.avatar} />
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.sender}>{combo.sender.nickname}</Text>
        <Text style={styles.action}>送出</Text>
        <Animated.View style={{ transform: [
          { scale: impact.interpolate({ inputRange: [0, 0.2, 0.5, 1], outputRange: [0.85, 1.2, 0.95, 1] }) },
          { rotate: impact.interpolate({ inputRange: [0, 0.2, 0.5, 1], outputRange: ["-12deg", "10deg", "-4deg", "0deg"] }) },
        ] }}>
          <Image source={combo.gift.iconUrl || combo.gift.staticResourceUrl} style={styles.gift} contentFit="contain" />
        </Animated.View>
        <View style={styles.quantity}>
          <Animated.View style={[styles.ring, {
            opacity: impact.interpolate({ inputRange: [0, 0.12, 0.55, 1], outputRange: [0, 0.85, 0, 0] }),
            transform: [{ scale: impact.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.45, 1.7, 1.7] }) }],
          }]} />
          {sparks.map((spark, index) => (
            <Animated.View key={index} style={[styles.spark, {
              backgroundColor: spark.color,
              opacity: impact.interpolate({ inputRange: [0, 0.12, 0.65, 1], outputRange: [0, 1, 0, 0] }),
              transform: [
                { translateX: impact.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0, spark.x, spark.x] }) },
                { translateY: impact.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0, spark.y, spark.y] }) },
                { scale: impact.interpolate({ inputRange: [0, 0.2, 0.65, 1], outputRange: [0.4, 1.2, 0.2, 0] }) },
                { rotate: "45deg" },
              ],
            }]} />
          ))}
          <Animated.View testID="channel-gift-combo-count" style={[styles.count, {
            transform: [
              { translateY: impact.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 1], outputRange: [6, -6, 2, -1, 0] }) },
              { scale: impact.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 1], outputRange: [0.7, peakScale, 0.9, 1.1, 1] }) },
              { rotate: impact.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 1], outputRange: ["-10deg", "5deg", "-3deg", "1deg", "0deg"] }) },
            ],
          }]}>
            <Svg width={countWidth} height={36} accessibilityLabel={count}>
              {/* 描边和填充分层，避免原生文字阴影在不同平台变成模糊光晕。 */}
              <SvgText x={4} y={26} fontSize={22} fontWeight="800" fontStyle="italic" fill="#FFF" stroke="#FFF" strokeWidth={3} strokeLinejoin="round">{count}</SvgText>
              <SvgText x={4} y={26} fontSize={22} fontWeight="800" fontStyle="italic" fill="#FF2354">{count}</SvgText>
            </Svg>
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: { alignSelf: "flex-start", maxWidth: "100%" },
  content: { minHeight: 40, flexDirection: "row", alignItems: "center", paddingLeft: 8, paddingRight: 4, gap: 4 },
  backgroundClip: { ...StyleSheet.absoluteFill, borderRadius: 8, overflow: "hidden" },
  shine: { position: "absolute", left: 0, top: 0, bottom: 0, width: 64 },
  progressTrack: { position: "absolute", left: 8, right: 8, bottom: 3, height: 2, borderRadius: 1, backgroundColor: "#FFE9A633" },
  progressFill: { ...StyleSheet.absoluteFill, borderRadius: 1, backgroundColor: "#FFD875", transformOrigin: "left center" },
  avatar: { width: 24, height: 24, borderRadius: 12, flexShrink: 0 },
  sender: { minWidth: 0, maxWidth: 160, flexShrink: 1, color: "#FFF", fontSize: 14, lineHeight: 20, fontWeight: "500" },
  action: { flexShrink: 0, color: "#FFF", fontSize: 13, lineHeight: 20 },
  gift: { width: 30, height: 30, flexShrink: 0 },
  quantity: { flexShrink: 0 },
  count: { transformOrigin: "right center" },
  ring: { position: "absolute", left: "50%", top: "50%", marginLeft: -18, marginTop: -14, width: 36, height: 28, borderRadius: 18, borderWidth: 1.5, borderColor: "#FFE9A6" },
  spark: { position: "absolute", left: "50%", top: "50%", marginLeft: -2, marginTop: -2, width: 4, height: 4, borderRadius: 1 },
});
