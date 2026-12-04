import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { MotionText } from "@/shared/motion/MotionText";
import type { MatchGame } from "@/features/match/api/match.types";
import { MatchRadar } from "@/features/match/components/MatchRadar";

export function CircleMatchHero({
  active,
  stepNumber,
  total,
  ready,
  game,
  submitting = false,
}: {
  active: boolean;
  stepNumber: number;
  total: number;
  ready: boolean;
  game?: Pick<MatchGame, "name" | "iconUrl"> | null;
  submitting?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);
  const progress = useSharedValue(stepNumber / total);
  const hop = useSharedValue(1);
  useEffect(() => {
    progress.set(
      withTiming(stepNumber / total, { duration: reducedMotion ? 0 : 300 }),
    );
  }, [stepNumber, total, progress, reducedMotion]);
  useEffect(() => {
    if (!active || reducedMotion) {
      hop.set(1);
      return;
    }
    hop.set(0);
    hop.set(withTiming(1, { duration: 300 }));
  }, [stepNumber, active, reducedMotion, hop]);
  const progressStyle = useAnimatedStyle(() => ({
    width: `${progress.get() * 100}%`,
  }));
  const pandaStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: Math.max(
          0,
          Math.min(trackWidth - 48, trackWidth * progress.get() - 24),
        ),
      },
      { translateY: -Math.sin(hop.get() * Math.PI) * 5 },
    ],
  }));
  return (
    <View>
      <View style={styles.status} accessibilityLiveRegion="polite">
        <Text style={styles.statusTitle}>
          {submitting ? "正在发起匹配…" : "等待匹配"}
        </Text>
        <Text style={styles.statusHint}>
          {ready
            ? "偏好已就绪，点击开始匹配"
            : "跟着熊猫，一步步找到合适的大神"}
        </Text>
      </View>
      <View style={styles.stage}>
        <Image
          source={require("../../../assets/images/bg_publish_dark.webp")}
          style={StyleSheet.absoluteFill}
          contentFit="fill"
          pointerEvents="none"
        />
        <MatchRadar active={active} game={game} />
      </View>
      <View
        style={styles.progressBox}
        accessibilityRole="progressbar"
        accessibilityLabel="匹配偏好填写进度"
        accessibilityValue={{ min: 0, max: total, now: stepNumber }}
      >
        <View
          style={styles.pandaLane}
          onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
        >
          <Animated.View style={[styles.pandaPosition, pandaStyle]}>
            <Image
              source={require("../../../assets/images/match-progress-panda.png")}
              style={styles.panda}
              contentFit="contain"
              accessibilityLabel="填写进度熊猫"
            />
          </Animated.View>
        </View>
        <View style={styles.track}>
          <Animated.View style={[styles.fill, progressStyle]} />
        </View>
        <View style={styles.progressLabels}>
          <Text style={styles.progressTitle}>填写进度</Text>
          <MotionText motionKey={`${stepNumber}/${total}`} style={styles.progressCount}>
            {stepNumber}/{total}
          </MotionText>
        </View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  status: {
    alignItems: "center",
    paddingVertical: 12,
    gap: 5,
    backgroundColor: "#FFF",
  },
  statusTitle: { color: "#343A49", fontSize: 15, fontWeight: "600" },
  statusHint: { color: "#A1A5B0", fontSize: 11 },
  stage: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    backgroundColor: "#0C0C2E",
  },
  progressBox: {
    backgroundColor: "#FFF",
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 4,
  },
  pandaLane: { height: 44 },
  pandaPosition: { position: "absolute", left: 0, bottom: 1 },
  panda: { width: 48, height: 38 },
  progressLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },
  progressTitle: { fontSize: 11, color: "#808593" },
  progressCount: { fontSize: 11, color: "#1BA58F", fontWeight: "600" },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E9002B",
    overflow: "hidden",
  },
  fill: { height: 4, backgroundColor: "#D3EE84", borderRadius: 2 },
});
