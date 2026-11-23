import { router } from "expo-router";
import { Platform } from "react-native";

/** 当前分支仅允许 iOS 进入苹果内购充值页。 */
export function navigateToStarRecharge(): void {
  if (Platform.OS !== "ios") {
    return;
  }

  router.push("/star-recharge");
}
