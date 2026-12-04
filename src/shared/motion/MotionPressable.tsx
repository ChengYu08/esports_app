import { forwardRef, useCallback, useState, type ComponentProps } from "react";
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type View,
} from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { triggerMotionHaptic, type MotionHaptic } from "./haptics";
import { motionDuration, motionEasing, motionScale } from "./tokens";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type MotionPressableFeedback = "button" | "card" | "icon" | "row" | "none";

export type MotionPressableProps = PressableProps & {
  animatedStyle?: ComponentProps<typeof Animated.View>["style"];
  feedback?: MotionPressableFeedback;
  haptic?: MotionHaptic;
};

function getPressedScale(feedback: MotionPressableFeedback): number {
  if (feedback === "card") {
    return motionScale.card;
  }
  if (feedback === "icon") {
    return motionScale.icon;
  }
  if (feedback === "button") {
    return motionScale.button;
  }
  return 1;
}

export const MotionPressable = forwardRef<View, MotionPressableProps>(
  function MotionPressable(
    {
      feedback = "card",
      haptic,
      disabled,
      hitSlop,
      pressRetentionOffset = 16,
      onPress,
      onPressIn,
      onPressOut,
      style,
      animatedStyle: externalAnimatedStyle,
      ...props
    },
    ref,
  ) {
    const pressProgress = useSharedValue(0);
    const [pressed, setPressed] = useState(false);
    const pressedScale = getPressedScale(feedback);

    const animatedStyle = useAnimatedStyle(() => ({
      opacity: feedback === "row" ? 1 - pressProgress.get() * 0.18 : 1,
      transform: [
        {
          scale: 1 - pressProgress.get() * (1 - pressedScale),
        },
      ],
    }));

    const handlePressIn = useCallback(
      (event: GestureResponderEvent) => {
        setPressed(true);
        if (feedback !== "none") {
          pressProgress.set(
            withTiming(1, {
              duration: motionDuration.pressIn,
              easing: motionEasing.out,
              reduceMotion: ReduceMotion.System,
            }),
          );
        }
        onPressIn?.(event);
      },
      [feedback, onPressIn, pressProgress],
    );

    const handlePressOut = useCallback(
      (event: GestureResponderEvent) => {
        setPressed(false);
        if (feedback !== "none") {
          pressProgress.set(
            withTiming(0, {
              duration: motionDuration.pressOut,
              easing: motionEasing.out,
              reduceMotion: ReduceMotion.System,
            }),
          );
        }
        onPressOut?.(event);
      },
      [feedback, onPressOut, pressProgress],
    );

    const handlePress = useCallback(
      (event: GestureResponderEvent) => {
        if (haptic) {
          triggerMotionHaptic(haptic).catch(() => undefined);
        }
        onPress?.(event);
      },
      [haptic, onPress],
    );

    const resolvedStyle =
      typeof style === "function"
        ? style({ pressed, hovered: false })
        : style;

    return (
      <AnimatedPressable
        {...props}
        ref={ref}
        disabled={disabled}
        hitSlop={hitSlop ?? (feedback === "icon" ? 10 : undefined)}
        pressRetentionOffset={pressRetentionOffset}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[resolvedStyle, externalAnimatedStyle, animatedStyle] as never}
      />
    );
  },
);
