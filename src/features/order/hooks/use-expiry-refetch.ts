import { queryClient } from "@/core/query/query-client";
import { useCallback, useEffect, useRef } from "react";

/**
 * 支付倒计时归零后的错峰补拉：服务端延迟消息关单比客户端倒计时晚几秒，
 * 一次重拉可能抢在关单前，按 0s / 4s / 12s 补拉三轮。同批到期订单复用同一轮。
 * queryKey 组成项变化（切范围/切筛选）时取消未完成的补拉，不占用新范围的刷新窗口。
 */
export function useExpiryRefetch(queryKey: readonly unknown[]) {
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scheduledRef = useRef(false);
  const clear = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    scheduledRef.current = false;
  }, []);
  // 组件卸载（离开订单页）后取消补拉，避免回到首页时继续请求旧列表。
  useEffect(() => clear, [clear]);
  const keySignature = queryKey.join("\u0000");
  useEffect(() => {
    clear();
  }, [clear, keySignature]);
  const trigger = useCallback(() => {
    if (scheduledRef.current) {
      return;
    }
    scheduledRef.current = true;
    const refetch = () =>
      queryClient
        .refetchQueries(
          { queryKey, exact: true, type: "active" },
          { cancelRefetch: false },
        )
        .catch(() => undefined);
    refetch();
    timersRef.current = [
      setTimeout(refetch, 4000),
      setTimeout(() => {
        refetch();
        timersRef.current = [];
        scheduledRef.current = false;
      }, 12000),
    ];
  }, [queryKey]);
  return { trigger, clear };
}
