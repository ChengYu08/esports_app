import { GiftRegular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Platform, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { colors } from "@/shared/theme/tokens";
import type { GiftAnimationSize } from "../gift.api";
import type { GiftChatMessage } from "@/features/message/chat-message";
import { SvgaGiftAnimation } from "./SvgaGiftAnimation";

const STATIC_DURATION_MS = 1500;
const LOADING_HINT_DELAY_MS = 350;
// 私聊以导航栏与输入区之间的消息区为基准，三个规格共用消息区中心。
const privateChatViewports = StyleSheet.create<Record<GiftAnimationSize, ViewStyle>>({
  SMALL: { width: "51.5%", height: "51.5%" },
  MEDIUM: { width: "76%", height: "76%" },
  LARGE: { width: "100%", height: "100%" },
});

// 频道房设计基准为 375×636，三档区域共用中心，随可用区域按比例缩放。
const channelRoomViewports = StyleSheet.create<Record<GiftAnimationSize, ViewStyle>>({
  SMALL: { width: `${193 / 375 * 100}%`, height: `${326 / 636 * 100}%` },
  MEDIUM: { width: "76%", height: `${484 / 636 * 100}%` },
  LARGE: { width: "100%", height: "100%" },
});

const voiceRoomViewports = StyleSheet.create<Record<GiftAnimationSize, ViewStyle>>({
  SMALL: { width: "56%", height: "48%", maxWidth: 176, maxHeight: 224 },
  MEDIUM: { width: "82%", height: "76%", maxWidth: 288, maxHeight: 384 },
  LARGE: { width: "100%", height: "100%" },
});

type PlaybackGift = Pick<GiftChatMessage, "id" | "iconUrl" | "mobileAnimationUrl" | "animationSize">;
type PlaybackProps = { gift: PlaybackGift; playbackId?: string; active?: boolean; onStarted?: () => void; onFinished: () => void };
type GiftScene = "private-chat" | "voice-room" | "channel-room";

export function GiftAnimation({ gift, playbackId, active = true, onStarted, onFinished, scene = "private-chat" }: PlaybackProps & { scene?: GiftScene }) {
  const viewports = scene === "voice-room" ? voiceRoomViewports
    : scene === "channel-room" ? channelRoomViewports : privateChatViewports;
  return (
    <GiftPlayback
      key={gift.mobileAnimationUrl ?? gift.id}
      gift={gift}
      playbackId={playbackId}
      active={active}
      viewport={viewports[gift.animationSize ?? "SMALL"] ?? viewports.SMALL}
      fillViewport={scene === "channel-room" || (scene === "private-chat" && (gift.animationSize === "MEDIUM" || gift.animationSize === "LARGE"))}
      onStarted={onStarted}
      onFinished={onFinished}
    />
  );
}

function GiftPlayback({ gift, playbackId = gift.id, viewport, fillViewport, active = true, onStarted, onFinished }: PlaybackProps & { viewport: ViewStyle; fillViewport: boolean }) {
  const [failedPlaybackId, setFailedPlaybackId] = useState<string>();
  const failed = failedPlaybackId === playbackId;
  const [startedPlaybackId, setStartedPlaybackId] = useState<string>();
  const handleStarted = useCallback(() => {
    setStartedPlaybackId(playbackId);
    onStarted?.();
  }, [onStarted, playbackId]);
  const showFallback = useCallback(() => setFailedPlaybackId(playbackId), [playbackId]);
  const mobileAnimationUrl = Platform.OS !== "web" ? gift.mobileAnimationUrl : undefined;
  const completed = useRef<string | undefined>(undefined);
  useEffect(() => {
    // 未配置动效时直接完成本轮，不额外播放礼物图标的浮现动画。
    if (active && !mobileAnimationUrl && completed.current !== playbackId) {
      completed.current = playbackId;
      onFinished();
    }
  }, [active, mobileAnimationUrl, onFinished, playbackId]);
  if (!mobileAnimationUrl) {
    return null;
  }

  return (
    <View pointerEvents={active ? "box-none" : "none"} style={[StyleSheet.absoluteFill, styles.stage, !active && styles.preparing]}>
      <View pointerEvents="none" style={[styles.viewport, viewport]}>
        {mobileAnimationUrl ? (
          <View style={[StyleSheet.absoluteFill, failed && styles.preparing]}>
            <SvgaGiftAnimation url={mobileAnimationUrl} playbackId={playbackId} active={active && !failed} fillViewport={fillViewport} onStarted={handleStarted} onFinished={onFinished} onUnavailable={showFallback} />
          </View>
        ) : null}
        {active && failed ? (
          <StaticGiftEffect key={playbackId} gift={gift} onStarted={onStarted} onFinished={onFinished} />
        ) : null}
      </View>
      {active && mobileAnimationUrl && !failed && startedPlaybackId !== playbackId ? <GiftLoadingHint key={playbackId} /> : null}
    </View>
  );
}

function GiftLoadingHint() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), LOADING_HINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) {
    return null;
  }
  return (
    <View pointerEvents="none" style={styles.loading}>
      <Text accessibilityLiveRegion="polite" style={styles.loadingText}>动效加载中…</Text>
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
  // 降级图片与缺图图标也填满当前规格的画布，不能把中屏和大屏都固定成 88px。
  staticStage: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center" },
  staticGift: { width: "100%", height: "100%" },
  loading: { position: "absolute", paddingVertical: 8, paddingHorizontal: 12, borderRadius: 16, backgroundColor: "#000000AA" },
  loadingText: { color: "#FFFFFF", fontSize: 13 },
});
