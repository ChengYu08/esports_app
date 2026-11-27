import { GiftRegular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { colors } from "@/shared/theme/tokens";
import type { GiftAnimationSize } from "../gift.api";
import type { GiftChatMessage } from "@/features/message/chat-message";
import { SvgaGiftAnimation } from "./SvgaGiftAnimation";

const STATIC_DURATION_MS = 1500;
// 私聊以导航栏与输入区之间的消息区为基准，三个规格共用消息区中心。
const privateChatViewports = StyleSheet.create<Record<GiftAnimationSize, ViewStyle>>({
  SMALL: { width: "51.5%", height: "51.5%" },
  MEDIUM: { width: "76%", height: "76%" },
  LARGE: { width: "100%", height: "100%" },
});

const voiceRoomViewports = StyleSheet.create<Record<GiftAnimationSize, ViewStyle>>({
  SMALL: { width: "56%", height: "48%", maxWidth: 176, maxHeight: 224 },
  MEDIUM: { width: "82%", height: "76%", maxWidth: 288, maxHeight: 384 },
  LARGE: { width: "100%", height: "100%" },
});

type PlaybackGift = Pick<GiftChatMessage, "id" | "iconUrl" | "mobileAnimationUrl" | "animationSize">;
type PlaybackProps = { gift: PlaybackGift; active?: boolean; onStarted?: () => void; onFinished: () => void; onSkip?: () => void };
type GiftScene = "private-chat" | "voice-room" | "channel-room";

export function GiftAnimation({ gift, active = true, onStarted, onFinished, onSkip, scene = "private-chat" }: PlaybackProps & { scene?: GiftScene }) {
  const viewports = scene === "voice-room" ? voiceRoomViewports : privateChatViewports;
  return (
    <GiftPlayback
      key={scene === "private-chat" ? gift.id : gift.mobileAnimationUrl ?? gift.id}
      gift={gift}
      active={active}
      viewport={scene !== "private-chat" && !gift.mobileAnimationUrl
        ? styles.lightweightViewport : viewports[gift.animationSize ?? "SMALL"] ?? viewports.SMALL}
      onStarted={onStarted}
      onFinished={onFinished}
      onSkip={onSkip}
    />
  );
}

function GiftPlayback({ gift, viewport, active = true, onStarted, onFinished, onSkip }: PlaybackProps & { viewport: ViewStyle }) {
  const [failed, setFailed] = useState(false);
  const showFallback = useCallback(() => setFailed(true), []);
  const mobileAnimationUrl = !failed && Platform.OS !== "web" ? gift.mobileAnimationUrl : undefined;

  return (
    <View pointerEvents={active ? "box-none" : "none"} style={[StyleSheet.absoluteFill, styles.stage, !active && styles.preparing]}>
      <View pointerEvents="none" style={[styles.viewport, viewport]}>
        {mobileAnimationUrl ? (
          <SvgaGiftAnimation url={mobileAnimationUrl} playbackId={gift.id} active={active} onStarted={onStarted} onFinished={onFinished} onUnavailable={showFallback} />
        ) : active ? (
          <StaticGiftEffect key={gift.id} gift={gift} onStarted={onStarted} onFinished={onFinished} />
        ) : null}
      </View>
      {active ? <Pressable accessibilityRole="button" accessibilityLabel="跳过礼物动效" onPress={onSkip ?? onFinished} style={styles.skip}>
        <Text style={styles.skipText}>跳过</Text>
      </Pressable> : null}
    </View>
  );
}

export function StaticGiftEffect({ gift, onStarted, onFinished }: PlaybackProps) {
  const [failed, setFailed] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const callbacks = useRef({ onStarted, onFinished });
  const source = gift.iconUrl;

  useEffect(() => {
    callbacks.current = { onStarted, onFinished };
  }, [onStarted, onFinished]);
  useEffect(() => {
    callbacks.current.onStarted?.();
    const effect = Animated.timing(progress, {
      toValue: 1, duration: STATIC_DURATION_MS, useNativeDriver: true, isInteraction: false,
    });
    effect.start(({ finished }) => {
      if (finished) {
        callbacks.current.onFinished();
      }
    });
    return () => effect.stop();
  }, [progress]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.staticStage, {
        opacity: progress.interpolate({ inputRange: [0, 0.15, 0.72, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, -12] }) }],
      }]}
    >
      {source && !failed ? (
        <Image source={source} contentFit="contain" onError={() => setFailed(true)} style={styles.staticGift} />
      ) : (
        <GiftRegular color={colors.brand} width="100%" height="100%" />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  preparing: { opacity: 0 },
  viewport: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  lightweightViewport: { width: 96, height: 96, overflow: "visible" },
  // 降级图片与缺图图标也填满当前规格的画布，不能把中屏和大屏都固定成 88px。
  staticStage: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center" },
  staticGift: { width: "100%", height: "100%" },
  skip: { position: "absolute", top: 8, right: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 16, backgroundColor: "#00000066" },
  skipText: { color: "#FFFFFF", fontSize: 12 },
});
