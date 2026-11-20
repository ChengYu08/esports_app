import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { GIFT_BUBBLE_MS, GIFT_COMBO_MS, type ChannelGiftCombo, type ChannelGiftNotice } from "../channel-gift-feedback";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");

export function ChannelGiftNoticeCard({ notice }: { notice: ChannelGiftNotice }) {
  return <GiftLine notice={notice} variant="notice" />;
}

function GiftLine({ notice, variant }: { notice: ChannelGiftNotice; variant: "notice" | "bubble" | "combo" }) {
  const recipients = notice.recipients.map(({ nickname }) => nickname).join("、");
  const { gift, quantity, sender } = notice;
  return (
    <View style={[styles.line, variant === "notice" && styles.notice]}>
      <Image source={sender.avatar ? { uri: sender.avatar } : defaultAvatar} style={styles.avatar} />
      <Text numberOfLines={1} style={[styles.sender, variant === "combo" && styles.comboText]}>{sender.nickname}</Text>
      {variant === "notice" ? <Text style={styles.label}>送礼</Text> : null}
      <Text style={styles.verb}>{variant === "combo" ? "送出" : "送给"}</Text>
      {variant !== "combo" ? <Text numberOfLines={1} style={styles.recipient}>{recipients}</Text> : null}
      <Image source={gift.iconAsset ?? gift.iconUrl} style={styles.icon} contentFit="contain" accessibilityLabel={gift.name} />
      <Text style={[styles.count, variant === "combo" && styles.comboCount]}>×{quantity}</Text>
    </View>
  );
}

export function ChannelGiftFeedEffects({
  bubbles, combos, latestGiftAt,
}: { bubbles: ChannelGiftNotice[]; combos: ChannelGiftCombo[]; latestGiftAt: number }) {
  const [tick, setTick] = useState(() => Date.now());
  const now = Math.max(tick, latestGiftAt);
  const visibleBubbles = bubbles.filter(({ sentAt }) => now < sentAt + GIFT_BUBBLE_MS).slice(-3);
  const visibleCombos = combos.filter(({ updatedAt }) => now < updatedAt + GIFT_COMBO_MS).slice(0, 3);
  const deadline = Math.min(
    ...visibleBubbles.map(({ sentAt }) => sentAt + GIFT_BUBBLE_MS),
    ...visibleCombos.map(({ updatedAt }) => updatedAt + GIFT_COMBO_MS),
  );
  useEffect(() => {
    if (!Number.isFinite(deadline)) {
      return;
    }
    const timer = setTimeout(() => setTick(Date.now()), Math.max(0, deadline - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [deadline]);

  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.effects}>
      {visibleBubbles.map((notice, index) => <ScrollingGiftBubble key={notice.id} notice={notice} row={index} />)}
      <View style={[styles.combos, visibleBubbles.length > 0 && styles.combosBelowBubble]}>
        {visibleCombos.map((combo) => <GiftComboBanner key={combo.id} combo={combo} />)}
      </View>
    </View>
  );
}

function ScrollingGiftBubble({ notice, row }: { notice: ChannelGiftNotice; row: number }) {
  const { width } = useWindowDimensions();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const elapsed = Math.max(0, Date.now() - notice.sentAt);
    progress.setValue(Math.min(1, elapsed / GIFT_BUBBLE_MS));
    const animation = Animated.timing(progress, {
      toValue: 1, duration: Math.max(0, GIFT_BUBBLE_MS - elapsed), easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [notice.sentAt, progress]);
  return (
    <Animated.View style={[styles.scrolling, {
      top: 4 + row * 3,
      maxWidth: width - 32,
      opacity: progress.interpolate({ inputRange: [0, 0.14, 0.9, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-width, width] }) }],
    }]}>
      <GiftLine notice={notice} variant="bubble" />
    </Animated.View>
  );
}

function GiftComboBanner({ combo }: { combo: ChannelGiftCombo }) {
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const remaining = Math.max(0, GIFT_COMBO_MS - (Date.now() - combo.updatedAt));
    progress.setValue(remaining / GIFT_COMBO_MS);
    const animation = Animated.timing(progress, {
      toValue: 0, duration: remaining, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [combo.updatedAt, progress]);
  return (
    <Animated.View style={[styles.combo, {
      opacity: progress.interpolate({ inputRange: [0, 0.07, 1], outputRange: [0, 1, 1] }),
    }]}>
      <GiftLine notice={{ ...combo, recipients: [combo.recipient] }} variant="combo" />
      <Animated.View style={[styles.progress, { transform: [{ scaleX: progress }] }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 4 },
  notice: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, backgroundColor: "#FFFFFF14" },
  avatar: { width: 20, height: 20, borderRadius: 10 },
  sender: { maxWidth: 96, flexShrink: 1, color: "#FE1F4C", fontSize: 13, lineHeight: 20 },
  verb: { color: "#FFF", fontSize: 13, lineHeight: 20 },
  label: { color: "#FF5373", backgroundColor: "#FF28512B", paddingHorizontal: 3, borderRadius: 3, overflow: "hidden", fontSize: 10, lineHeight: 15 },
  recipient: { flexShrink: 1, color: "#FF6B86", fontSize: 13, lineHeight: 20 },
  icon: { width: 26, height: 26 },
  count: { color: "#FE1F4C", fontSize: 16, fontWeight: "700", lineHeight: 21 },
  effects: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" },
  scrolling: { position: "absolute", left: 16, minHeight: 40, justifyContent: "center", backgroundColor: "#38343BF5", borderRadius: 8, paddingHorizontal: 8 },
  combos: { position: "absolute", top: 4, left: 16, right: 16, gap: 5 },
  combosBelowBubble: { top: 49 },
  combo: { alignSelf: "flex-start", maxWidth: "100%", borderRadius: 8, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 5, backgroundColor: "#534029F5", borderWidth: StyleSheet.hairlineWidth, borderColor: "#CFAB71" },
  comboText: { color: "#FFF3D9", fontWeight: "600" },
  comboCount: { color: "#FFE3AA", fontSize: 19, lineHeight: 24 },
  progress: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundColor: "#F6CA78", transformOrigin: "left" },
});
