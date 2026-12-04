import { useEffect, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { interpolateColor, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { MotionPressable, type MotionPressableProps } from "./MotionPressable";
import { motionDuration, motionEasing } from "./tokens";

type MotionChoiceProps = Omit<MotionPressableProps, "style" | "children"> & {
  selected?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  inactiveColor?: string;
  inactiveBorderColor?: string;
  activeColor?: string;
  activeBorderColor?: string;
};

/** 选项的底色和描边平滑过渡，点击立即执行，不等待动效结束。 */
export function MotionChoice({
  selected = false,
  inactiveColor = "#FFF",
  inactiveBorderColor = "#E8E9EE",
  activeColor = "#E0F7F1",
  activeBorderColor = "#B2E8DA",
  style,
  children,
  accessibilityState,
  ...props
}: MotionChoiceProps) {
  const progress = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    progress.set(withTiming(selected ? 1 : 0, {
      duration: motionDuration.state,
      easing: motionEasing.out,
      reduceMotion: ReduceMotion.System,
    }));
  }, [selected, progress]);
  const colorStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.get(), [0, 1], [inactiveColor, activeColor]),
    borderColor: interpolateColor(progress.get(), [0, 1], [inactiveBorderColor, activeBorderColor]),
  }));
  return (
    <MotionPressable {...props} accessibilityState={{ ...accessibilityState, selected }} style={style} animatedStyle={colorStyle}>
      {children}
    </MotionPressable>
  );
}
