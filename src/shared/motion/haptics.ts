import * as Haptics from "expo-haptics";

export type MotionHaptic =
  | "selection"
  | "light"
  | "medium"
  | "success"
  | "warning"
  | "error";

export function triggerMotionHaptic(type: MotionHaptic): Promise<void> {
  switch (type) {
    case "selection":
      return Haptics.selectionAsync();
    case "light":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case "medium":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case "success":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case "warning":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    case "error":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}
