import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MatchingCountdownText } from "@/features/match/components/MatchingCountdownText";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

const FOOTER_CONTENT_BOTTOM = 22;

type MatchingWaitingViewProps = {
  countdownText: string;
  countdownSec: number;
  onCancel?: () => void;
};

const TITLE_LINES = [
  "大神抢单中",
  "正在为你寻找最稳的车",
  "匹配靠技术，不是运气",
] as const;

function AnimatedEllipsis() {
  return (
    <View style={styles.ellipsisRow} pointerEvents="none">
      {[0, 1, 2].map((index) => (
        <EllipsisDot key={index} delay={index * 160} />
      ))}
    </View>
  );
}

function EllipsisDot({ delay }: { delay: number }) {
  const opacity = useSharedValue(0.25);

  useEffect(() => {
    opacity.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(1, {
              duration: 320,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(0.25, {
              duration: 500,
              easing: Easing.inOut(Easing.ease),
            }),
          ),
          -1,
          false,
        ),
      ),
    );
  }, [delay, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return (
    <Animated.Text style={[styles.ellipsisDot, animatedStyle]}>·</Animated.Text>
  );
}

function RollingTitleText() {
  const reducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reducedMotion) {
      return;
    }
    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % TITLE_LINES.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [reducedMotion]);

  return (
    <Animated.Text
      key={index}
      entering={FadeIn.duration(260)}
      style={styles.title}
    >
      {TITLE_LINES[index]}
    </Animated.Text>
  );
}

function AnimatedTitle() {
  return (
    <View style={styles.titleRow}>
      <RollingTitleText />
      <AnimatedEllipsis />
    </View>
  );
}

export function MatchingWaitingView({
  countdownText,
  countdownSec,
  onCancel,
}: MatchingWaitingViewProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <View style={styles.main} />

      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + FOOTER_CONTENT_BOTTOM },
        ]}
      >
        <View style={styles.textBlock}>
          <AnimatedTitle />
          <MatchingCountdownText
            countdownText={countdownText}
            seconds={countdownSec}
          />
        </View>

        {onCancel ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="取消匹配"
            onPress={onCancel}
            style={({ pressed }) => [
              styles.cancelButton,
              pressed && styles.pressed,
            ]}
          >
            <Animated.Text style={styles.cancelText}>取消匹配</Animated.Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  main: {
    flex: 1,
  },
  textBlock: {
    width: "100%",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
  },
  ellipsisRow: {
    flexDirection: "row",
    marginLeft: 6,
  },
  ellipsisDot: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "600",
    color: "#FFFFFF",
    width: 10,
    textAlign: "center",
  },
  footer: {
    paddingTop: 8,
    paddingHorizontal: 16,
    gap: 18,
  },
  cancelButton: {
    height: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  cancelText: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
    color: "#FFFFFF",
  },
  pressed: {
    opacity: 0.85,
  },
});
