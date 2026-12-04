import { useEffect, useId } from "react";
import { AppState, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { ClipPath, Defs, Image as SvgImage, Path } from "react-native-svg";

const PANDA_SOURCE = require("../../../assets/images/match-progress-panda.png");
const PANDA_VIEW_BOX = "0 0 176 129";

export function ShakingPanda({ active, style }: { active: boolean; style: StyleProp<ViewStyle> }) {
  const reducedMotion = useReducedMotion();
  const headAngle = useSharedValue(0);
  const clipPrefix = `panda-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const headClip = `${clipPrefix}-head`;
  const scarfClip = `${clipPrefix}-scarf`;

  useEffect(() => {
    if (!active || reducedMotion) {
      return;
    }
    const resetMotion = () => {
      cancelAnimation(headAngle);
      headAngle.set(0);
    };
    const updateMotion = (state: string) => {
      resetMotion();
      if (state === "active") {
        const timing = { easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System };
        headAngle.set(withRepeat(
          withSequence(
            ReduceMotion.System,
            withTiming(-2.4, { ...timing, duration: 820 }),
            withTiming(3.5, { ...timing, duration: 680 }),
          ),
          -1,
          false,
          undefined,
          ReduceMotion.System,
        ));
      }
    };
    const subscription = AppState.addEventListener("change", updateMotion);
    updateMotion(AppState.currentState);
    return () => {
      subscription.remove();
      resetMotion();
    };
  }, [active, headAngle, reducedMotion]);

  const headMotion = useAnimatedStyle(() => ({
    transform: [{ rotate: `${headAngle.get()}deg` }],
  }));
  return (
    <View pointerEvents="none" accessible={false} style={style}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.head, headMotion]}>
        <Svg viewBox={PANDA_VIEW_BOX} width="100%" height="100%">
          <Defs>
            <ClipPath id={headClip}>
              <Path d="M0 0H176V122C152 93 133 87 98 102C74 109 55 129 32 126L0 113Z" />
            </ClipPath>
          </Defs>
          <SvgImage href={PANDA_SOURCE} width={176} height={129} clipPath={`url(#${headClip})`} />
        </Svg>
      </Animated.View>
      <Svg viewBox={PANDA_VIEW_BOX} width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <ClipPath id={scarfClip}>
            <Path d="M0 90C14 91 21 108 38 112C60 118 78 101 99 94C131 82 155 77 176 104V129H0Z" />
          </ClipPath>
        </Defs>
        <SvgImage href={PANDA_SOURCE} width={176} height={129} clipPath={`url(#${scarfClip})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { transformOrigin: "50% 72%" },
});
