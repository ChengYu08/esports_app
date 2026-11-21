import { Easing } from "react-native-reanimated";

export const motionDuration = {
  pressIn: 100,
  pressOut: 120,
  state: 180,
  contentEnter: 220,
  contentExit: 180,
  overlayEnter: 180,
  overlayExit: 160,
  sheet: 300,
} as const;

export const motionScale = {
  button: 0.97,
  card: 0.985,
  icon: 0.94,
} as const;

export const motionEasing = {
  out: Easing.bezier(0.23, 1, 0.32, 1),
  inOut: Easing.bezier(0.77, 0, 0.175, 1),
  sheet: Easing.bezier(0.32, 0.72, 0, 1),
} as const;

export const motionSpring = {
  settle: { duration: 400, dampingRatio: 1 },
  gesture: { duration: 400, dampingRatio: 0.8 },
  sheet: { duration: 300, dampingRatio: 0.8 },
} as const;
