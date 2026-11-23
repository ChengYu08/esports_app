import { useAuthStore } from "@esports/auth";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";

import { ApiError } from "@/core/network/api-client";
import type { ComputedActivityResult } from "@/features/activity/activity-status";
import { claimActivityCoupon } from "@/features/activity/api/activity.api";
import type { ActivityDetail } from "@/features/activity/api/activity.types";
import { activityDetailQueryKey } from "@/features/activity/hooks/use-activity-detail";
import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";
import { requireLogin } from "@/shared/navigation/require-login";
import { showToast } from "@/shared/ui/app-toast";

const ACTIVITY_COUPON_CLAIM = "ACTIVITY_COUPON_CLAIM";

/**
 * 活动领券：ACTIVE 且无可用券时抢券；有 usableUserCouponId 时展示「去使用」（本次仅展示，不跳转）。
 */
export function useSeckillCouponClaim(
  detail: ActivityDetail,
  computed: ComputedActivityResult | null,
) {
  const token = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const [claiming, setClaiming] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  const [claimedCoupon, setClaimedCoupon] = useState<MyActivityCoupon | null>(null);

  const isCouponClaim = detail.activityType === ACTIVITY_COUPON_CLAIM;
  const hasUsableCoupon = Boolean(detail.usableUserCouponId);

  const showGoUse = useMemo(
    () => isCouponClaim && hasUsableCoupon,
    [hasUsableCoupon, isCouponClaim],
  );

  const canClaim = useMemo(
    () =>
      isCouponClaim &&
      !hasUsableCoupon &&
      computed?.status === "ACTIVE" &&
      !claiming,
    [claiming, computed?.status, hasUsableCoupon, isCouponClaim],
  );

  const showGrabCoupon = useMemo(
    () => isCouponClaim && !hasUsableCoupon && computed?.status === "ACTIVE",
    [computed?.status, hasUsableCoupon, isCouponClaim],
  );

  const closeSuccessDialog = useCallback(() => {
    setSuccessVisible(false);
  }, []);

  const handleClaim = useCallback(async () => {
    if (!canClaim || claiming) {
      return;
    }
    if (!requireLogin() || !token) {
      return;
    }
    setClaiming(true);
    try {
      const coupon = await claimActivityCoupon(detail.activityId, token);
      setClaimedCoupon(coupon);
      setSuccessVisible(true);
      await queryClient.invalidateQueries({
        queryKey: activityDetailQueryKey(detail.activityCode),
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "NOT_LOGGED_IN") {
        requireLogin();
        return;
      }
      const message = error instanceof Error ? error.message : "抢券失败，请稍后重试";
      showToast(message);
      void queryClient.invalidateQueries({
        queryKey: activityDetailQueryKey(detail.activityCode),
      });
    } finally {
      setClaiming(false);
    }
  }, [
    canClaim,
    claiming,
    detail.activityCode,
    detail.activityId,
    queryClient,
    token,
  ]);

  return {
    isCouponClaim,
    showGoUse,
    showGrabCoupon,
    canClaim,
    claiming,
    claimedCoupon,
    successVisible,
    closeSuccessDialog,
    handleClaim,
  };
}
