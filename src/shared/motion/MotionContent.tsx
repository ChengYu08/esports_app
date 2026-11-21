import type { PropsWithChildren } from "react";
import type { ViewProps } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  ReduceMotion,
} from "react-native-reanimated";

import { motionDuration, motionEasing } from "./tokens";

const CONTENT_ENTER = FadeIn.duration(motionDuration.contentEnter)
  .easing(motionEasing.out)
  .reduceMotion(ReduceMotion.System);

const CONTENT_EXIT = FadeOut.duration(motionDuration.contentExit)
  .easing(motionEasing.out)
  .reduceMotion(ReduceMotion.System);

const CONTENT_LAYOUT = LinearTransition.duration(motionDuration.state)
  .easing(motionEasing.inOut)
  .reduceMotion(ReduceMotion.System);

export function MotionContent({
  children,
  ...props
}: PropsWithChildren<ViewProps>) {
  return (
    <Animated.View
      {...props}
      entering={CONTENT_ENTER}
      exiting={CONTENT_EXIT}
      layout={CONTENT_LAYOUT}
    >
      {children}
    </Animated.View>
  );
}
