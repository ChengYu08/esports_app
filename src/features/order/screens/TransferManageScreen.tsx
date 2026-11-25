import { router } from "expo-router";
import { useEffect } from "react";
import { showToast } from "@/shared/ui/app-toast";

/** 非 Android 平台收到旧跳转或深链时返回原页面。 */
export default function TransferManageScreen() {
  useEffect(() => {
    showToast("请去 PC 上俱乐部后台处理");
    router.back();
  }, []);
  return null;
}
