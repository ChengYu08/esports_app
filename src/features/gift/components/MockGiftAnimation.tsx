import { GiftRegular } from "@fluentui/react-native-icons";
import { useAudioPlayer, type AudioPlayer } from "expo-audio";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { colors } from "@/shared/theme/tokens";
import type { GiftAnimationSize } from "../gift.api";
import type { MockGiftMessage } from "../gift.mock";

const ANIMATION_DURATION_MS = 4000;
const FIRST_FRAME_TIMEOUT_MS = 1600;
const STATIC_DURATION_MS = 1500;
const animation = __DEV__ ? require("../../../../assets/gift/mock-rose-portrait.webp") as number : undefined;
const audio = __DEV__ ? require("../../../../assets/gift/mock-rose-portrait.m4a") as number : null;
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

type PlaybackGift = Pick<MockGiftMessage, "id" | "iconAsset" | "iconUrl" | "mockAnimationSize">;
type PlaybackProps = { gift: PlaybackGift; onFinished: () => void };
type GiftScene = "private-chat" | "voice-room" | "channel-room";

export function MockGiftAnimation({
  gift, preload, onFinished, scene = "private-chat",
}: { gift: PlaybackGift | null; preload: boolean; onFinished: () => void; scene?: GiftScene }) {
  const player = useAudioPlayer(audio, { downloadFirst: true });

  if (gift) {
    const viewports = scene === "voice-room" ? voiceRoomViewports : privateChatViewports;
    return (
      <GiftPlayback
        key={gift.id}
        gift={gift}
        player={player}
        viewport={viewports[gift.mockAnimationSize ?? "SMALL"]}
        duration={scene === "channel-room" ? 3800 : ANIMATION_DURATION_MS}
        onFinished={onFinished}
      />
    );
  }
  if (preload && animation && Platform.OS !== "web") {
    // 预加载只填充缓存，正式播放挂载新视图，从第一帧自动起播。
    return <Image source={animation} style={[StyleSheet.absoluteFill, styles.preload]} cachePolicy="memory-disk" autoplay={false} pointerEvents="none" />;
  }
  return null;
}

function GiftPlayback({ gift, player, viewport, duration, onFinished }: PlaybackProps & { player: AudioPlayer; viewport: ViewStyle; duration: number }) {
  const [failed, setFailed] = useState(false);
  const size = gift.mockAnimationSize;
  const animated = Boolean(animation && size && !failed);
  const started = useRef(false);
  const playbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!animated) {
      return;
    }
    const firstFrameTimer = setTimeout(() => {
      if (!started.current) {
        setFailed(true);
      }
    }, FIRST_FRAME_TIMEOUT_MS);
    return () => {
      clearTimeout(firstFrameTimer);
      if (playbackTimer.current !== null) {
        clearTimeout(playbackTimer.current);
      }
      if (started.current && player.playing) {
        player.pause();
      }
    };
  }, [animated, player]);

  function startPlayback() {
    if (started.current) {
      return;
    }
    started.current = true;
    playbackTimer.current = setTimeout(onFinished, duration);
    try {
      if (player.isLoaded) {
        player.seekTo(0).catch(() => undefined);
        player.play();
      }
    } catch {
      // 音频不可用时继续播放画面。
    }
  }

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.stage]}>
      <View pointerEvents="none" style={[styles.viewport, viewport]}>
        {animated ? (
          <Image
            source={animation}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            priority="high"
            cachePolicy="memory-disk"
            autoplay
            onDisplay={startPlayback}
            onError={() => setFailed(true)}
          />
        ) : (
          <StaticGiftEffect gift={gift} onFinished={onFinished} />
        )}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="跳过礼物动效" onPress={onFinished} style={styles.skip}>
        <Text style={styles.skipText}>跳过</Text>
      </Pressable>
    </View>
  );
}

export function StaticGiftEffect({ gift, onFinished }: PlaybackProps) {
  const [failed, setFailed] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const source = gift.iconAsset ?? gift.iconUrl;

  useEffect(() => {
    const effect = Animated.timing(progress, {
      toValue: 1, duration: STATIC_DURATION_MS, useNativeDriver: true, isInteraction: false,
    });
    effect.start(({ finished }) => {
      if (finished) {
        onFinished();
      }
    });
    return () => effect.stop();
  }, [onFinished, progress]);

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
  preload: { opacity: 0 },
  stage: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  viewport: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  staticGift: { width: 88, height: 88 },
  skip: { position: "absolute", top: 8, right: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 16, backgroundColor: "#00000066" },
  skipText: { color: "#FFFFFF", fontSize: 12 },
});
