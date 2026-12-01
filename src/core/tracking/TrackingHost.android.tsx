import { usePathname, useRootNavigationState } from "expo-router";
import { useEffect } from "react";

import { tracker } from "./tracker";

/** 由根布局在隐私同意且启动会话恢复完成后挂载。 */
export function TrackingHost() {
  const pathname = usePathname();
  const navigationState = useRootNavigationState();

  useEffect(() => {
    tracker.init();
    return () => tracker.destroy();
  }, []);

  useEffect(() => {
    if (!navigationState?.key) {
      return;
    }
    // 只使用路径，不采集查询参数中的手机号、令牌或业务表单。
    tracker.visitPage(pathname);
  }, [navigationState?.key, pathname]);

  return null;
}
