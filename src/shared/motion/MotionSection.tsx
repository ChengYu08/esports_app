import type { PropsWithChildren } from "react";
import { useMemo } from "react";
import type { ViewProps } from "react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";

import { motionDuration, motionEasing } from "./tokens";

type MotionSectionProps = PropsWithChildren<
  ViewProps & {
    delay?: number;
  }
>;

/** 页面内静态分区首次挂载时的轻量错峰入场，不用于虚拟列表行。 */
export function MotionSection({
  children,
  delay = 0,
  ...props
}: MotionSectionProps) {
  const entering = useMemo(
    () =>
      FadeInDown.duration(motionDuration.contentEnter)
        .delay(delay)
        .easing(motionEasing.out)
        .withInitialValues({
          opacity: 0,
          transform: [{ translateY: 12 }],
        })
        .reduceMotion(ReduceMotion.System),
    [delay],
  );

  return (
    <Animated.View {...props} entering={entering}>
      {children}
    </Animated.View>
  );
}
