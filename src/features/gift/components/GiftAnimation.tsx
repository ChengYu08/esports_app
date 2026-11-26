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
type PlaybackProps = { gift: PlaybackGift; onStarted?: () => void; onFinished: () => void };
type GiftScene = "private-chat" | "voice-room" | "channel-room";

export function GiftAnimation({ gift, onStarted, onFinished, scene = "private-chat" }: PlaybackProps & { scene?: GiftScene }) {
  const viewports = scene === "voice-room" ? voiceRoomViewports : privateChatViewports;
  return (
    <GiftPlayback
      key={gift.id}
      gift={gift}
      viewport={viewports[gift.animationSize ?? "SMALL"] ?? viewports.SMALL}
      onStarted={onStarted}
      onFinished={onFinished}
    />
  );
}

function GiftPlayback({ gift, viewport, onStarted, onFinished }: PlaybackProps & { viewport: ViewStyle }) {
  const [failed, setFailed] = useState(false);
  const showFallback = useCallback(() => setFailed(true), []);
  const mobileAnimationUrl = !failed && Platform.OS !== "web" ? gift.mobileAnimationUrl : undefined;

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.stage]}>
      <View pointerEvents="none" style={[styles.viewport, viewport]}>
        {mobileAnimationUrl ? (
          <SvgaGiftAnimation url={mobileAnimationUrl} onStarted={onStarted} onFinished={onFinished} onUnavailable={showFallback} />
        ) : (
          <StaticGiftEffect gift={gift} onStarted={onStarted} onFinished={onFinished} />
        )}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="跳过礼物动效" onPress={onFinished} style={styles.skip}>
        <Text style={styles.skipText}>跳过</Text>
      </Pressable>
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
      style={{
        opacity: progress.interpolate({ inputRange: [0, 0.15, 0.72, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, -12] }) }],
      }}
    >
      {source && !failed ? (
        <Image source={source} contentFit="contain" onError={() => setFailed(true)} style={styles.staticGift} />
      ) : (
        <GiftRegular color={colors.brand} width={72} height={72} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  viewport: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  staticGift: { width: 88, height: 88 },
  skip: { position: "absolute", top: 8, right: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 16, backgroundColor: "#00000066" },
  skipText: { color: "#FFFFFF", fontSize: 12 },
});
