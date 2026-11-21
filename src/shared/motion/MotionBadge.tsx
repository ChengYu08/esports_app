import type { TextProps, ViewProps } from "react-native";
import Animated, {
  FadeInDown,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  ZoomIn,
} from "react-native-reanimated";

import { motionDuration, motionEasing } from "./tokens";

const BADGE_ENTER = ZoomIn.duration(motionDuration.state)
  .easing(motionEasing.out)
  .withInitialValues({ transform: [{ scale: 0.84 }] })
  .reduceMotion(ReduceMotion.System);

const BADGE_EXIT = FadeOut.duration(120)
  .easing(motionEasing.out)
  .reduceMotion(ReduceMotion.System);

const BADGE_LAYOUT = LinearTransition.duration(motionDuration.state)
  .easing(motionEasing.inOut)
  .reduceMotion(ReduceMotion.System);

const BADGE_VALUE_ENTER = FadeInDown.duration(140)
  .easing(motionEasing.out)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 3 }] })
  .reduceMotion(ReduceMotion.System);

type MotionBadgeProps = Omit<ViewProps, "children"> & {
  label: string | number | null | undefined;
  textStyle?: TextProps["style"];
};

/** 数量徽标的出现、消失和数字变化动效，适用于未读数与通知计数。 */
export function MotionBadge({
  label,
  style,
  textStyle,
  ...props
}: MotionBadgeProps) {
  const text = label == null ? "" : String(label);

  if (!text) {
    return null;
  }

  return (
    <Animated.View
      {...props}
      entering={BADGE_ENTER}
      exiting={BADGE_EXIT}
      layout={BADGE_LAYOUT}
      style={style}
    >
      <Animated.Text
        key={text}
        entering={BADGE_VALUE_ENTER}
        style={textStyle}
      >
        {text}
      </Animated.Text>
    </Animated.View>
  );
}
