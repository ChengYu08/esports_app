import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { motionEasing } from "./tokens";

/** 常态缓慢转动，提交时加快；后台及减少动态效果时停止旋转。 */
export function MotionActivityRing({
  active,
  idle = false,
  trigger = 0,
  size = 46,
  color = "#FFF",
}: { active: boolean; idle?: boolean; trigger?: number; size?: number; color?: string }) {
  const reducedMotion = useReducedMotion();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const lastTrigger = useRef(trigger);
  const rotation = useSharedValue(0);
  const opacity = useSharedValue(0);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    const tapped = trigger !== lastTrigger.current;
    lastTrigger.current = trigger;
    cancelAnimation(rotation);
    cancelAnimation(opacity);
    rotation.set(0);
    if (!foreground || reducedMotion) {
      opacity.set((active || idle) && foreground ? 0.5 : 0);
      return;
    }
    if (active || idle) {
      opacity.set(active ? 1 : 0.8);
      rotation.set(withRepeat(withTiming(360, {
        duration: active ? 1100 : 2800,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.System,
      }), -1, false, undefined, ReduceMotion.System));
    } else if (tapped) {
      opacity.set(1);
      rotation.set(withTiming(360, {
        duration: 650,
        easing: motionEasing.out,
        reduceMotion: ReduceMotion.System,
      }));
      opacity.set(withDelay(450, withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System })));
    } else {
      opacity.set(0);
    }
    return () => {
      cancelAnimation(rotation);
      cancelAnimation(opacity);
    };
  }, [active, idle, trigger, foreground, reducedMotion, rotation, opacity]);
  const ringStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ rotate: `${rotation.get()}deg` }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      testID="match-activity-ring"
      style={[{
        position: "absolute",
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: "transparent",
        borderTopColor: color,
        borderRightColor: color,
      }, ringStyle]}
    />
  );
}
