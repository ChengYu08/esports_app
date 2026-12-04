import { useEffect, type PropsWithChildren } from "react";
import type { ViewProps } from "react-native";
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { motionDuration, motionEasing } from "./tokens";

/** 切换内容时轻量淡入，不重新挂载子页面，保留表单与滚动位置。 */
export function MotionFocus({
  active,
  transitionKey,
  children,
  style,
  ...props
}: PropsWithChildren<ViewProps & { active: boolean; transitionKey?: string }>) {
  const reducedMotion = useReducedMotion();
  const appearance = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(appearance);
    if (!active || reducedMotion) {
      appearance.set(1);
      return;
    }
    appearance.set(0);
    appearance.set(withTiming(1, {
      duration: motionDuration.contentEnter,
      easing: motionEasing.out,
      reduceMotion: ReduceMotion.System,
    }));
    return () => cancelAnimation(appearance);
  }, [active, transitionKey, reducedMotion, appearance]);
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 0.84 + appearance.get() * 0.16,
    transform: [{ translateY: (1 - appearance.get()) * 6 }],
  }));
  return <Animated.View {...props} style={[style, animatedStyle]}>{children}</Animated.View>;
}
