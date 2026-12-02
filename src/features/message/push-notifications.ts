import { logger } from "@/core/logging/logger";
import { Platform } from "react-native";

import ExpoAppToolkit from "../../../modules/expo-app-toolkit";

export function clearChatPushNotifications() {
  if (Platform.OS !== "android") {
    return;
  }
  ExpoAppToolkit?.clearRongPushNotifications?.().catch((error: unknown) => {
    logger.warn("清除聊天推送通知失败", {
      error: error instanceof Error ? error.message : String(error),
    });
  });
}
