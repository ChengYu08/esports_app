import { StyleSheet, View } from "react-native";
import { RootSiblingPortal } from "react-native-root-siblings";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
} from "react-native-reanimated";

import { ShuttleTransitionVideo } from "@/shared/ui/ShuttleTransitionVideo";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const TRANSITION_ENTERING = FadeIn.duration(120)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.System);
const TRANSITION_EXITING = FadeOut.duration(180)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.System);

type HomeHouseTransitionProps = {
  visible: boolean;
  onFinished: () => void;
};

export function HomeHouseTransition({
  visible,
  onFinished,
}: HomeHouseTransitionProps) {
  return (
    <RootSiblingPortal>
      {visible ? (
        <>
          <Animated.View
            entering={TRANSITION_ENTERING}
            exiting={TRANSITION_EXITING}
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.root]}
          >
            <ShuttleTransitionVideo onFinished={onFinished} />
          </Animated.View>
          <View pointerEvents="box-only" style={StyleSheet.absoluteFill} />
        </>
      ) : null}
    </RootSiblingPortal>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: "#0C0C2E",
  },
});
