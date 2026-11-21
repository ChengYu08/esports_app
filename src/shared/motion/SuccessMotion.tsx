import LottieView from "lottie-react-native";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

const successAnimation = require("../../../assets/animations/success-check.json");

export function SuccessMotion({
  size = 120,
  style,
}: {
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <LottieView
      autoPlay={!reducedMotion}
      loop={false}
      progress={reducedMotion ? 1 : undefined}
      resizeMode="contain"
      source={successAnimation}
      style={[styles.animation, { width: size, height: size }, style]}
    />
  );
}

const styles = StyleSheet.create({
  animation: {
    alignSelf: "center",
  },
});
