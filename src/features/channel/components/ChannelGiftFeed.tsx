import { Image } from "expo-image";
import { useEffect, useEffectEvent, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, type LayoutRectangle } from "react-native";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { clientAuthApi } from "@/features/auth/client-auth.api";
import { PropMaterialBackground } from "@/shared/ui/PropMaterialBackground";
import { SessionUserAvatar } from "@/shared/ui/SessionUserAvatar";
import type { AvatarFrame } from "@/types/avatar";

import { GIFT_BUBBLE_MS, GIFT_COMBO_MS, type ChannelGiftCombo, type ChannelGiftNotice } from "../channel-gift-feedback";
import { ChannelGiftComboBanner } from "./ChannelGiftComboBanner";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const BUBBLE_HEIGHT = 40;
const BUBBLE_TOP = 4;
const BUBBLE_ROW_OFFSET = 3;

function limitName(name: string) {
  const chars = Array.from(name);
  return chars.length > 8 ? `${chars.slice(0, 8).join("")}…` : name;
}

export function ChannelGiftNoticeCard({ notice, frame }: { notice: ChannelGiftNotice; frame?: AvatarFrame | null }) {
  return <GiftLine notice={notice} variant="notice" frame={frame} />;
}

function GiftLine({ notice, variant, frame }: { notice: ChannelGiftNotice; variant: "notice" | "bubble"; frame?: AvatarFrame | null }) {
  const recipients = notice.recipients.map(({ nickname }) => limitName(nickname)).join("、");
  const { gift, quantity, sender } = notice;
  const token = useAuthStore((state) => state.accessToken);
  const ownId = useAuthStore((state) => state.user?.id);
  const profile = useQuery({
    queryKey: ["gift-banner-profile", token, sender.userId],
    queryFn: () => clientAuthApi.getUserProfile(token!, sender.userId),
    enabled: Boolean(variant === "notice" && frame === undefined && token && sender.userId && String(ownId) !== String(sender.userId)),
    staleTime: 60_000,
    retry: 0,
  });
  return (
    <View style={[styles.line, variant === "notice" && styles.notice]}>
      {variant === "notice" ? <SessionUserAvatar userId={sender.userId} frame={frame === undefined ? profile.data?.appearance?.avatarFrame : frame} source={sender.avatar ? { uri: sender.avatar } : defaultAvatar} size={20} /> : <Image source={sender.avatar ? { uri: sender.avatar } : defaultAvatar} style={styles.avatar} />}
      <Text numberOfLines={1} style={styles.sender}>{limitName(sender.nickname)}</Text>
      {variant === "notice" ? <Text style={styles.label}>送礼</Text> : null}
      <Text style={styles.verb}>送给</Text>
      <Text numberOfLines={1} style={styles.recipient}>{recipients}</Text>
      <Image source={gift.iconUrl} style={styles.icon} contentFit="contain" accessibilityLabel={gift.name} />
      <Text style={styles.count}>×{quantity}</Text>
    </View>
  );
}

export function ChannelGiftFeedEffects({
  bubbles, combos, latestGiftAt, comboTop = 4, feedLayout, panelVisible = false, onBubbleFinished,
}: {
  bubbles: ChannelGiftNotice[];
  combos: ChannelGiftCombo[];
  latestGiftAt: number;
  comboTop?: number;
  feedLayout: Pick<LayoutRectangle, "y" | "height">;
  panelVisible?: boolean;
  onBubbleFinished: (id: string) => void;
}) {
  const [viewportWidth, setViewportWidth] = useState(0);
  const [tick, setTick] = useState(() => Date.now());
  const now = Math.max(tick, latestGiftAt);
  // 气泡由实际动画结束回调移除，新消息排在后面，不能挤掉正在播放的气泡。
  const visibleBubbles = bubbles.slice(0, 3);
  const visibleCombos = combos.filter(({ updatedAt }) => now < updatedAt + GIFT_COMBO_MS).slice(0, 3);
  const deadline = Math.min(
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
      onLayout={({ nativeEvent }) => setViewportWidth(nativeEvent.layout.width)}
    >
      <View testID="channel-gift-effects-stack" style={[styles.stack, panelVisible ? styles.stackBottom : styles.stackTop]}>
        {bubbleHeight > 0 ? (
          <View style={{ height: bubbleHeight }}>
            {viewportWidth > 0 ? visibleBubbles.map((notice, index) => <ScrollingGiftBubble key={notice.id} notice={notice} row={index} viewportWidth={viewportWidth} onFinished={onBubbleFinished} />) : null}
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

function ScrollingGiftBubble({ notice, row, viewportWidth, onFinished }: {
  notice: ChannelGiftNotice; row: number; viewportWidth: number; onFinished: (id: string) => void;
}) {
  const [bubbleWidth, setBubbleWidth] = useState(0);
  const [loadedBanner, setLoadedBanner] = useState<string | null>(null);
  const token = useAuthStore((state) => state.accessToken);
  const profile = useQuery({
    queryKey: ["gift-banner-profile", token, notice.sender.userId],
    queryFn: () => clientAuthApi.getUserProfile(token!, notice.sender.userId),
    enabled: Boolean(token && notice.sender.userId),
    staleTime: 60_000,
    retry: 0,
  });
  const banner = profile.data?.appearance?.giftBanner;
  const bannerKey = banner?.animationUrl || banner?.coverUrl || "";
  const [progress] = useState(() => new Animated.Value(0));
  const ready = viewportWidth > 0 && bubbleWidth > 0;
  const finish = useEffectEvent(() => onFinished(notice.id));
  useEffect(() => {
    if (!ready) {
      return;
    }
    // 从首次可播放时开始计满三秒，不扣除接口延迟、时钟偏差或布局等待。
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1, duration: GIFT_BUBBLE_MS, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished) {
        finish();
      }
    });
    return () => animation.stop();
  }, [progress, ready]);
  return (
    <Animated.View testID="channel-gift-bubble" onLayout={({ nativeEvent }) => setBubbleWidth(nativeEvent.layout.width)} style={[styles.scrolling, {
      top: BUBBLE_TOP + row * BUBBLE_ROW_OFFSET,
      maxWidth: Math.max(0, viewportWidth - 32),
      opacity: ready ? 1 : 0,
      backgroundColor: bannerKey && loadedBanner === bannerKey ? "transparent" : "#38343BF5",
      // 气泡右缘贴着跑道左缘入场，左缘越过跑道右缘后离场，不增加屏外空跑。
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-bubbleWidth, viewportWidth] }) }],
    }]}>
      {bannerKey ? <PropMaterialBackground key={bannerKey} material={banner} nineSlice onLoaded={() => setLoadedBanner(bannerKey)} onError={() => setLoadedBanner(null)} /> : null}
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
  scrolling: { position: "absolute", left: 0, minHeight: BUBBLE_HEIGHT, justifyContent: "center", borderRadius: 8, paddingHorizontal: 8 },
  combos: { marginHorizontal: 16, gap: 5 },
});
