import { useMemo, type PropsWithChildren } from "react";
import type { ViewProps } from "react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { motionDuration, motionEasing } from "./tokens";

/** 只给首屏前六项短促错峰入场，后续分页不排长动画队列。 */
export function MotionListItem({ index, ...props }: PropsWithChildren<ViewProps & { index: number }>) {
  const entering = useMemo(() => index < 6
    ? FadeInDown.duration(motionDuration.contentEnter)
      .delay(index * 18)
      .easing(motionEasing.out)
      .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })
      .reduceMotion(ReduceMotion.System)
    : undefined, [index]);
  return <Animated.View {...props} entering={entering} />;
}
