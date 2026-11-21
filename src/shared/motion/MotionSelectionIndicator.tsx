import { useEffect } from "react";
import {
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  ReduceMotion,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { motionDuration, motionEasing } from "./tokens";

type MotionSelectionIndicatorProps = {
  selected: boolean;
  variant: "checkbox" | "radio";
  size?: number;
  activeColor?: string;
  inactiveColor?: string;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

/** 单选与复选状态的颜色、标记显隐过渡，由外层交互组件负责无障碍语义。 */
export function MotionSelectionIndicator({
  selected,
  variant,
  size = 20,
  activeColor = "#FE1F4C",
  inactiveColor = "#CCCCCC",
  borderRadius = variant === "radio" ? size / 2 : size / 4,
  style,
}: MotionSelectionIndicatorProps) {
  const progress = useSharedValue(selected ? 1 : 0);
  const dotSize = Math.max(6, Math.round(size / 2));

  useEffect(() => {
    progress.set(
      withTiming(selected ? 1 : 0, {
        duration: motionDuration.state,
        easing: motionEasing.inOut,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [progress, selected]);

  const trackStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(
      progress.get(),
      [0, 1],
      [inactiveColor, activeColor],
    ),
    backgroundColor:
      variant === "checkbox"
        ? interpolateColor(
            progress.get(),
            [0, 1],
            ["rgba(0, 0, 0, 0)", activeColor],
          )
        : "rgba(0, 0, 0, 0)",
  }));
  const markStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [
      { scale: interpolate(progress.get(), [0, 1], [0.72, 1]) },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.track,
        { width: size, height: size, borderRadius },
        trackStyle,
        style,
      ]}
    >
      {variant === "radio" ? (
        <Animated.View
          style={[
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: activeColor,
            },
            markStyle,
          ]}
        />
      ) : (
        <Animated.Text
          allowFontScaling={false}
          style={[
            styles.check,
            { fontSize: size * 0.68, lineHeight: size * 0.82 },
            markStyle,
          ]}
        >
          ✓
        </Animated.Text>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  track: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  check: {
    color: "#FFFFFF",
    fontWeight: "700",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
