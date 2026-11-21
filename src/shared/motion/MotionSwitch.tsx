import { useEffect } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { MotionPressable } from "./MotionPressable";
import { motionDuration, motionEasing } from "./tokens";

type MotionSwitchProps = {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
  loading?: boolean;
  width?: number;
  height?: number;
  padding?: number;
  activeColor?: string;
  inactiveColor?: string;
  indicatorColor?: string;
  style?: StyleProp<ViewStyle>;
};

/** 统一的开关状态过渡，颜色与滑块都在 UI 线程完成。 */
export function MotionSwitch({
  value,
  onValueChange,
  accessibilityLabel,
  disabled = false,
  loading = false,
  width = 40,
  height = 22,
  padding = 2,
  activeColor = "#36C277",
  inactiveColor = "#CCCCCC",
  indicatorColor = "#FFFFFF",
  style,
}: MotionSwitchProps) {
  const progress = useSharedValue(value ? 1 : 0);
  const knobSize = height - padding * 2;
  const travel = width - knobSize - padding * 2;
  const interactionDisabled = disabled || loading;

  useEffect(() => {
    progress.set(
      withTiming(value ? 1 : 0, {
        duration: motionDuration.state,
        easing: motionEasing.inOut,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [progress, value]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.get(),
      [0, 1],
      [inactiveColor, activeColor],
    ),
  }));

  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.get() * travel }],
  }));

  return (
    <MotionPressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: interactionDisabled }}
      disabled={interactionDisabled}
      feedback="none"
      haptic="selection"
      hitSlop={10}
      onPress={() => {
        onValueChange(!value);
      }}
      style={[{ width, height }, style]}
    >
      <Animated.View
        style={[
          styles.track,
          {
            width,
            height,
            borderRadius: height / 2,
            padding,
            opacity: disabled && !loading ? 0.5 : 1,
          },
          trackStyle,
        ]}
      >
        <Animated.View
          style={[
            styles.knob,
            {
              width: knobSize,
              height: knobSize,
              borderRadius: knobSize / 2,
              opacity: loading ? 0 : 1,
            },
            knobStyle,
          ]}
        />
        {loading ? (
          <ActivityIndicator
            color={indicatorColor}
            size={Math.max(12, knobSize - 4)}
            style={styles.indicator}
          />
        ) : null}
      </Animated.View>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  track: {
    justifyContent: "center",
    alignItems: "flex-start",
  },
  knob: {
    backgroundColor: "#FFFFFF",
  },
  indicator: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});
