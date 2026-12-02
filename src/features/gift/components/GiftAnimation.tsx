import { GiftRegular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Platform,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";

import type { GiftChatMessage } from "@/features/message/chat-message";
import { colors } from "@/shared/theme/tokens";
import type { GiftAnimationSize } from "../gift.api";
import { SvgaGiftAnimation } from "./SvgaGiftAnimation";

const STATIC_DURATION_MS = 1500;
const LOADING_HINT_DELAY_MS = 350;
// 大礼物以底部为锚点额外放大，减少素材自带的顶部留白。
const LARGE_CONTENT_SCALE = 1.1;
// 三种场景共用可用播放区域的宽高占比，素材等比放大铺满对应区域。
const viewports = StyleSheet.create<Record<GiftAnimationSize, ViewStyle>>({
  SMALL: { width: "45%", height: "45%" },
  MEDIUM: { width: "75%", height: "75%" },
  LARGE: { width: "100%", height: "100%" },
});

type PlaybackGift = Pick<
  GiftChatMessage,
  "id" | "iconUrl" | "mobileAnimationUrl" | "animationSize"
>;
type PlaybackProps = {
  gift: PlaybackGift;
  playbackId?: string;
  active?: boolean;
  onStarted?: () => void;
  onFinished: () => void;
};
type GiftScene = "private-chat" | "voice-room" | "channel-room";

export function GiftAnimation({
  gift,
  playbackId,
  active = true,
  onStarted,
  onFinished,
  scene = "private-chat",
}: PlaybackProps & { scene?: GiftScene }) {
  const viewport = viewports[gift.animationSize ?? "SMALL"] ?? viewports.SMALL;
  return (
    <GiftPlayback
      key={gift.mobileAnimationUrl ?? gift.id}
      gift={gift}
      playbackId={playbackId}
      active={active}
      viewport={viewport}
      topAligned={scene !== "voice-room"}
      onStarted={onStarted}
      onFinished={onFinished}
    />
  );
}

function GiftPlayback({
  gift,
  playbackId = gift.id,
  viewport,
  topAligned,
  active = true,
  onStarted,
  onFinished,
}: PlaybackProps & { viewport: ViewStyle; topAligned: boolean }) {
  const [failedPlaybackId, setFailedPlaybackId] = useState<string>();
  const failed = failedPlaybackId === playbackId;
  const [startedPlaybackId, setStartedPlaybackId] = useState<string>();
  const handleStarted = useCallback(() => {
    setStartedPlaybackId(playbackId);
    onStarted?.();
  }, [onStarted, playbackId]);
  const showFallback = useCallback(
    () => setFailedPlaybackId(playbackId),
    [playbackId],
  );
  const mobileAnimationUrl =
    Platform.OS !== "web" ? gift.mobileAnimationUrl : undefined;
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
    <View
      pointerEvents={active ? "box-none" : "none"}
      style={[
        StyleSheet.absoluteFill,
        styles.stage,
        topAligned && styles.topAligned,
        !active && styles.preparing,
      ]}
    >
      <View pointerEvents="none" style={[styles.viewport, viewport]}>
        {mobileAnimationUrl ? (
          <View style={[StyleSheet.absoluteFill, failed && styles.preparing]}>
            <SvgaGiftAnimation
              url={mobileAnimationUrl}
              playbackId={playbackId}
              active={active && !failed}
              fillViewport
              contentScale={gift.animationSize === "LARGE" ? LARGE_CONTENT_SCALE : 1}
              edgeFadePercent={gift.animationSize === "LARGE" ? 5 : 25}
              horizontalEdgeFadePercent={
                gift.animationSize === "LARGE" ? 0 : 25
              }
              onStarted={handleStarted}
              onFinished={onFinished}
              onUnavailable={showFallback}
            />
          </View>
        ) : null}
        {active && failed ? (
          <StaticGiftEffect
            key={playbackId}
            gift={gift}
            onStarted={onStarted}
            onFinished={onFinished}
          />
        ) : null}
        {active &&
        mobileAnimationUrl &&
        !failed &&
        startedPlaybackId !== playbackId ? (
          <GiftLoadingHint key={playbackId} />
        ) : null}
      </View>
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
      <Text accessibilityLiveRegion="polite" style={styles.loadingText}>
        动效加载中…
      </Text>
    </View>
  );
}

export function StaticGiftEffect({
  gift,
  onStarted,
  onFinished,
}: PlaybackProps) {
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
      toValue: 1,
      duration: STATIC_DURATION_MS,
      useNativeDriver: true,
      isInteraction: false,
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
      style={[
        styles.staticStage,
        {
          opacity: progress.interpolate({
            inputRange: [0, 0.15, 0.72, 1],
            outputRange: [0, 1, 1, 0],
          }),
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [12, -12],
              }),
            },
          ],
        },
      ]}
    >
      {source && !failed ? (
        <Image
          source={source}
          contentFit="contain"
          onError={() => setFailed(true)}
          style={styles.staticGift}
        />
      ) : (
        <GiftRegular color={colors.brand} width="100%" height="100%" />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  topAligned: { justifyContent: "flex-start" },
  preparing: { opacity: 0 },
  viewport: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  // 降级图片与缺图图标也填满当前规格的画布，不能把中屏和大屏都固定成 88px。
  staticStage: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  staticGift: { width: "100%", height: "100%" },
  loading: {
    position: "absolute",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "#000000AA",
  },
  loadingText: { color: "#FFFFFF", fontSize: 13 },
});
