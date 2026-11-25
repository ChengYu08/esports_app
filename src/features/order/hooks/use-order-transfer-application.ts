import { useAuthStore } from "@esports/auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { queryClient } from "@/core/query/query-client";
import { showToast } from "@/shared/ui/app-toast";
import { orderDetailQueryKey, refreshOrderAfterAction } from "../order-query";

/** 列表与详情共用最新订单校验，避免沿用旧卡片打开转单申请。 */
export function useOrderTransferApplication() {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const [application, setApplication] = useState<{ orderId: string; userId: string }>();
  const checking = useRef(false);
  const requestVersion = useRef(0);

  useEffect(() => () => { requestVersion.current += 1; }, [token, userId]);

  const openTransferApplication = useCallback(async (orderId: string) => {
    if (!token || !userId || checking.current) {
      return;
    }
    checking.current = true;
    const version = requestVersion.current;
    try {
      const order = await refreshOrderAfterAction(orderId, token, userId);
      if (version !== requestVersion.current || useAuthStore.getState().user?.id !== userId) {
        return;
      }
      queryClient.setQueryData(orderDetailQueryKey(orderId, "accept", userId), order);
      if (!order.actions.some((action) => action.key === "transferApply")) {
        showToast(order.orderTransferInfo?.status === "TIMED_OUT"
          ? "转单已超时，页面已刷新"
          : "订单状态已更新，当前无法申请转单");
        return;
      }
      setApplication({ orderId, userId });
    } catch {
      if (version === requestVersion.current && useAuthStore.getState().user?.id === userId) {
        showToast("获取订单最新状态失败，请刷新后重试");
      }
    } finally {
      checking.current = false;
    }
  }, [token, userId]);

  const closeTransferApplication = useCallback(() => setApplication(undefined), []);
  return {
    transferApplyId: application?.userId === userId ? application?.orderId : undefined,
    openTransferApplication,
    closeTransferApplication,
  };
}
