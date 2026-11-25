import { useAuthStore } from "@esports/auth";
import { QueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";

import { tryRestoreActiveMatch } from "@/features/match/hooks/use-quick-match-session";
import { requireLogin } from "@/shared/navigation/require-login";
import { showToast } from "@/shared/ui/app-toast";

/**
 * 活动用券入口：登录校验 → 有进行中匹配则恢复 → 否则进入发布页锁定态。
 * @returns true 已跳转（发布页或匹配中）；false 未登录等中断
 */
export async function openActivityCouponUse(
  userCouponId: number | string,
  queryClient: QueryClient,
  fromOneClickMatch = false,
): Promise<boolean> {
  if (!requireLogin()) {
    return false;
  }
  const token = useAuthStore.getState().accessToken;
  if (!token) {
    return false;
  }

  const id = Number(userCouponId);
  if (!Number.isFinite(id) || id <= 0) {
    showToast("优惠券无效");
    return false;
  }

  const restored = await tryRestoreActiveMatch(token, queryClient);
  if (restored) {
    return true;
  }

  router.push({
    pathname: "/match",
    params: {
      userCouponId: String(Math.trunc(id)),
      ...(fromOneClickMatch ? { fromOneClickMatch: "1" } : {}),
    },
  } as Href);
  return true;
}
