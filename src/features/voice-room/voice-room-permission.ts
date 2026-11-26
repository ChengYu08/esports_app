import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from "expo-audio";
import { Linking } from "react-native";

import { useAppConfirm } from "@/shared/ui/app-confirm";

/**
 * 开麦前的麦克风权限流程（语聊房/频道大厅共用）：
 * 已授权直接放行；被永久拒绝引导去系统设置；首次未授权弹说明后再次申请。
 * 无法授权时返回 false，调用方保持仅收听模式。
 */
export async function ensureRecordingPermission(): Promise<boolean> {
  let currentPermission: Awaited<ReturnType<typeof getRecordingPermissionsAsync>> | null = null;
  try {
    currentPermission = await getRecordingPermissionsAsync();
  } catch {
    // Continue with the explanatory dialog when the native permission status is unavailable.
  }

  if (currentPermission?.granted) {
    return true;
  }

  if (currentPermission && !currentPermission.canAskAgain) {
    const goSettings = await useAppConfirm.getState().confirm({
      title: "需要麦克风权限",
      message: "请在系统设置中允许盼之电竞使用麦克风后再开麦。",
      cancelText: "取消",
      confirmText: "去设置",
    });
    if (goSettings) {
      void Linking.openSettings();
    }
    return false;
  }

  const goAuthorize = await useAppConfirm.getState().confirm({
    title: "需要麦克风权限",
    message: "开麦需要使用麦克风，请允许盼之电竞访问麦克风。",
    cancelText: "取消",
    confirmText: "去授权",
  });
  if (!goAuthorize) {
    return false;
  }

  try {
    const permission = await requestRecordingPermissionsAsync();
    if (permission.granted) {
      return true;
    }
    if (!permission.canAskAgain) {
      const goSettings = await useAppConfirm.getState().confirm({
        title: "麦克风权限已关闭",
        message: "请在系统设置中允许盼之电竞使用麦克风后再开麦。",
        cancelText: "取消",
        confirmText: "去设置",
      });
      if (goSettings) {
        void Linking.openSettings();
      }
    }
  } catch {
    // The caller keeps the room in listen-only mode when permission cannot be requested.
  }
  return false;
}
