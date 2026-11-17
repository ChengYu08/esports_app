import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";

import { ApiError } from "@/core/network/api-client";
import type { ComputedActivityResult } from "@/features/activity/activity-status";
import type { ActivityDetail } from "@/features/activity/api/activity.types";
import {
  createReservation,
  fetchReservationStatus,
} from "@/features/activity/api/reservation.api";
import { requireLogin } from "@/shared/navigation/require-login";
import { showToast } from "@/shared/ui/app-toast";

export const seckillReservationQueryKey = (activityCode: string) =>
  ["activity", "seckill", "reservation", activityCode] as const;

/**
 * 秒杀未开抢预约：NOT_STARTED 时拉 status；可预约展示预约按钮，
 * 不可预约/已预约展示即将开抢；预约成功弹窗并切到即将开抢。
 */
export function useSeckillReservation(
  detail: ActivityDetail,
  computed: ComputedActivityResult | null,
) {
  const token = useAuthStore((state) => state.accessToken);
  const [reserving, setReserving] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  /** 预约成功后本地强制视为已预约，避免等 refetch 前仍显示预约按钮。 */
  const [forcedReserved, setForcedReserved] = useState(false);

  const notStarted = computed?.status === "NOT_STARTED";

  const statusQuery = useQuery({
    queryKey: [...seckillReservationQueryKey(detail.activityCode), token ?? ""],
    queryFn: ({ signal }) =>
      fetchReservationStatus(detail.activityCode, token || undefined, signal),
    enabled: notStarted && Boolean(detail.activityCode),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const canReserve = useMemo(() => {
    if (forcedReserved || !notStarted || statusQuery.isError) {
      return false;
    }
    return Boolean(statusQuery.data?.canReserve);
  }, [forcedReserved, notStarted, statusQuery.data?.canReserve, statusQuery.isError]);

  /** 可预约；加载中/失败/已预约均不展示预约按钮。 */
  const showReserve = notStarted && canReserve;
  /** 未开抢且不可预约（含加载中兜底），避免短暂露出「立即参与」。 */
  const showIncoming = notStarted && !showReserve;

  const closeSuccessDialog = useCallback(() => {
    setSuccessVisible(false);
  }, []);

  const handleReserve = useCallback(async () => {
    if (!notStarted || reserving || !canReserve) {
      return;
    }
    if (!requireLogin() || !token) {
      return;
    }
    setReserving(true);
    try {
      await createReservation(detail.activityCode, token);
      setForcedReserved(true);
      setSuccessVisible(true);
      void statusQuery.refetch();
    } catch (error) {
      if (error instanceof ApiError && error.code === "NOT_LOGGED_IN") {
        requireLogin();
        return;
      }
      const message = error instanceof Error ? error.message : "预约失败，请重试";
      showToast(message);
    } finally {
      setReserving(false);
    }
  }, [canReserve, detail.activityCode, notStarted, reserving, statusQuery, token]);

  return {
    showReserve,
    showIncoming,
    reserving,
    handleReserve,
    successVisible,
    closeSuccessDialog,
  };
}
