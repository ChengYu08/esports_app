import type { Key } from "react";
import type { TextProps } from "react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";

import { motionDuration, motionEasing } from "./tokens";

const VALUE_ENTER = FadeInDown.duration(motionDuration.state)
  .easing(motionEasing.out)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 4 }] })
  .reduceMotion(ReduceMotion.System);

type MotionTextProps = TextProps & {
  motionKey: Key;
};

/** 数字或短状态文案变化时轻量上浮淡入，不用于长段正文。 */
export function MotionText({ motionKey, children, ...props }: MotionTextProps) {
  return (
    <Animated.Text key={motionKey} {...props} entering={VALUE_ENTER}>
      {children}
    </Animated.Text>
  );
}
