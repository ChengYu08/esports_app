import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useEvent, useVideoPlayer, VideoView } from "react-native-video";
import { useReducedMotion } from "react-native-reanimated";

const splashImage = require("../../../assets/images/splash-screen.png");
const splashVideo = require("../../../assets/videos/startup.mp4");
const VIDEO_TIMEOUT_MS = 20_000;
const REDUCED_MOTION_DISPLAY_MS = 1000;

type Props = {
  onFinished: () => void;
};

export function StartupSplash({ onFinished }: Props) {
  return (
    <SafeAreaProvider style={styles.provider}>
      <StartupSplashContent onFinished={onFinished} />
    </SafeAreaProvider>
  );
}

function StartupSplashContent({ onFinished }: Props) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const finishedRef = useRef(false);
  const [videoReady, setVideoReady] = useState(false);
  const player = useVideoPlayer(splashVideo, (currentPlayer) => {
    currentPlayer.loop = false;
    currentPlayer.muted = true;
    currentPlayer.playInBackground = false;
    currentPlayer.playWhenInactive = false;
    currentPlayer.disableAudioSessionManagement = true;
  });

  const finish = useCallback(() => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    onFinished();
  }, [onFinished]);

  const revealVideo = useCallback(() => {
    setVideoReady(true);
  }, []);

  useEvent(player, "onReadyToDisplay", revealVideo);
  useEvent(player, "onEnd", finish);
  useEvent(player, "onError", finish);

  const skipVideo = useCallback(() => {
    player.pause();
    finish();
  }, [finish, player]);

  useEffect(() => {
    if (reduceMotion) {
      const timer = setTimeout(finish, REDUCED_MOTION_DISPLAY_MS);
      return () => clearTimeout(timer);
    }

    player.play();
    // 视频解码或原生回调异常时不能让用户永久停在启动页。
    const timer = setTimeout(finish, VIDEO_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
      player.pause();
    };
  }, [finish, player, reduceMotion]);

  return (
    <View style={styles.screen}>
      <VideoView
        controls={false}
        keepScreenAwake={false}
        player={player}
        pointerEvents="none"
        resizeMode="cover"
        style={StyleSheet.absoluteFill}
      />
      {!videoReady || reduceMotion ? (
        <Image
          accessibilityIgnoresInvertColors
          contentFit="fill"
          source={splashImage}
          style={StyleSheet.absoluteFill}
          transition={0}
        />
      ) : null}
      <Pressable
        accessibilityLabel="跳过启动视频"
        accessibilityRole="button"
        hitSlop={4}
        onPress={skipVideo}
        style={({ pressed }) => [
          styles.skipButton,
          { top: insets.top + 12 },
          pressed && styles.skipButtonPressed,
        ]}
      >
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.skipText}>
          跳过
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // Android 全屏边到边需由这个 Provider 测量系统栏，避免首帧被压缩后留黑边。
  // contentFit 用 fill：与原生 windowBackground 的 bitmap gravity fill 几何完全
  // 一致（拉伸铺满窗口），两层重叠时零位移，避免 cover 裁剪导致的启动图抖动。
  // 静态图覆盖到视频真实首帧上屏，避免原生启动图与视频之间闪白。
  provider: {
    flex: 1,
  },
  screen: {
    flex: 1,
  },
  skipButton: {
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.36)",
    borderColor: "rgba(255, 255, 255, 0.45)",
    borderCurve: "continuous",
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    height: 44,
    justifyContent: "center",
    minWidth: 68,
    paddingHorizontal: 16,
    position: "absolute",
    right: 16,
  },
  skipButtonPressed: {
    opacity: 0.72,
  },
  skipText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
