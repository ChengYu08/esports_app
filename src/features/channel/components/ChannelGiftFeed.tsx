import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions, type LayoutRectangle } from "react-native";

import { GIFT_BUBBLE_MS, GIFT_COMBO_MS, type ChannelGiftCombo, type ChannelGiftNotice } from "../channel-gift-feedback";
import { ChannelGiftComboBanner } from "./ChannelGiftComboBanner";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const BUBBLE_HEIGHT = 40;
const BUBBLE_TOP = 4;
const BUBBLE_ROW_OFFSET = 3;

export function ChannelGiftNoticeCard({ notice }: { notice: ChannelGiftNotice }) {
  return <GiftLine notice={notice} variant="notice" />;
}

function GiftLine({ notice, variant }: { notice: ChannelGiftNotice; variant: "notice" | "bubble" }) {
  const recipients = notice.recipients.map(({ nickname }) => nickname).join("、");
  const { gift, quantity, sender } = notice;
  return (
    <View style={[styles.line, variant === "notice" && styles.notice]}>
      <Image source={sender.avatar ? { uri: sender.avatar } : defaultAvatar} style={styles.avatar} />
      <Text numberOfLines={1} style={styles.sender}>{sender.nickname}</Text>
      {variant === "notice" ? <Text style={styles.label}>送礼</Text> : null}
      <Text style={styles.verb}>送给</Text>
      <Text numberOfLines={1} style={styles.recipient}>{recipients}</Text>
      <Image source={gift.iconUrl} style={styles.icon} contentFit="contain" accessibilityLabel={gift.name} />
      <Text style={styles.count}>×{quantity}</Text>
    </View>
  );
}

export function ChannelGiftFeedEffects({
  bubbles, combos, latestGiftAt, comboTop = 4, feedLayout, panelVisible = false,
}: {
  bubbles: ChannelGiftNotice[];
  combos: ChannelGiftCombo[];
  latestGiftAt: number;
  comboTop?: number;
  feedLayout: Pick<LayoutRectangle, "y" | "height">;
  panelVisible?: boolean;
}) {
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

  const bubbleHeight = visibleBubbles.length
    ? BUBBLE_TOP + BUBBLE_HEIGHT + (visibleBubbles.length - 1) * BUBBLE_ROW_OFFSET : 0;
  // 展开送礼面板时消息区会缩短。从消息区底边往上排，保留浮窗的完整高度。
  const bounds = panelVisible
    ? { top: 0, height: feedLayout.y + feedLayout.height }
    : { top: feedLayout.y, height: feedLayout.height };
  return (
    <View
      testID="channel-gift-effects"
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.effects, bounds]}
    >
      <View testID="channel-gift-effects-stack" style={[styles.stack, panelVisible ? styles.stackBottom : styles.stackTop]}>
        {bubbleHeight > 0 ? (
          <View style={{ height: bubbleHeight }}>
            {visibleBubbles.map((notice, index) => <ScrollingGiftBubble key={notice.id} notice={notice} row={index} />)}
          </View>
        ) : null}
        {visibleCombos.length > 0 ? (
          <View style={[styles.combos, { marginTop: panelVisible ? 4 : Math.max(4, comboTop - bubbleHeight) }]}>
            {visibleCombos.map((combo) => <ChannelGiftComboBanner key={combo.id} combo={combo} />)}
          </View>
        ) : null}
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
    <Animated.View testID="channel-gift-bubble" style={[styles.scrolling, {
      top: BUBBLE_TOP + row * BUBBLE_ROW_OFFSET,
      maxWidth: width - 32,
      opacity: progress.interpolate({ inputRange: [0, 0.14, 0.9, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-width, width] }) }],
    }]}>
      <GiftLine notice={notice} variant="bubble" />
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
  effects: { position: "absolute", left: 0, right: 0, overflow: "hidden" },
  stack: { position: "absolute", left: 0, right: 0 },
  stackTop: { top: 0 },
  stackBottom: { bottom: 4 },
  scrolling: { position: "absolute", left: 16, minHeight: BUBBLE_HEIGHT, justifyContent: "center", backgroundColor: "#38343BF5", borderRadius: 8, paddingHorizontal: 8 },
  combos: { marginHorizontal: 16, gap: 5 },
});
