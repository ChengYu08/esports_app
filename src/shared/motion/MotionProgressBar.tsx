import { useEffect, useState } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

type MotionProgressBarProps = {
  progress: number;
  accessibilityLabel?: string;
  height?: number;
  trackColor?: string;
  fillColor?: string;
  style?: StyleProp<ViewStyle>;
};

/** 绝对定位的无子元素填充条，持续追赶最新进度，避免网络回调造成跳格。 */
export function MotionProgressBar({
  progress,
  accessibilityLabel = "进度",
  height = 3,
  trackColor = "rgba(255, 255, 255, 0.28)",
  fillColor = "#FFFFFF",
  style,
}: MotionProgressBarProps) {
  const normalizedProgress = Math.max(0, Math.min(progress, 1));
  const [trackWidth, setTrackWidth] = useState(0);
  const animatedProgress = useSharedValue(normalizedProgress);

  useEffect(() => {
    animatedProgress.set(
      withTiming(normalizedProgress, {
        duration: 180,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [animatedProgress, normalizedProgress]);

  const fillStyle = useAnimatedStyle(() => ({
    width: animatedProgress.get() * trackWidth,
  }));
  const handleLayout = (event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="progressbar"
      accessibilityValue={{
        min: 0,
        max: 100,
        now: Math.round(normalizedProgress * 100),
      }}
      onLayout={handleLayout}
      style={[
        styles.track,
        { height, borderRadius: height / 2, backgroundColor: trackColor },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            height,
            borderRadius: height / 2,
            backgroundColor: fillColor,
          },
          fillStyle,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: "100%",
    overflow: "hidden",
  },
  fill: {
    position: "absolute",
    top: 0,
    left: 0,
  },
});
