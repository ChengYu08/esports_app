import { queryClient } from "@/core/query/query-client";
import type { InfiniteData } from "@tanstack/react-query";
import { fetchExamOrderDetail, type ExamOrder } from "./exam-order.api";
import type { ExamOrderFilter } from "./exam-order-query";

/** 订单真实状态 → 列表筛选（与 buildExamOrderQuery 对齐，已结束是取消/退款聚合状态）。 */
function examFilterMatches(filter: ExamOrderFilter, status: string): boolean {
  if (filter === "all") {
    return true;
  }
  if (filter === "canceled") {
    return status === "CANCELLED" || status === "CANCELED" || status === "REFUNDED";
  }
  const statusByFilter = { pending: "PENDING_PAY", accepted: "ACCEPTED", service: "IN_SERVICE", completed: "COMPLETED" } as const;
  return statusByFilter[filter] === status;
}

type ExamOrderPage = { records: ExamOrder[]; hasMore: boolean };

/**
 * 考官拒单 / 考生取消 / 开始考核 / 提交考核结果后，以详情为准就地刷新列表（对齐 refreshOrderAfterAction）：
 * 分页列表接口此时可能仍返回旧状态，先失效重拉，再用 getDetail 的结果替换缓存中的该单；
 * 各筛选下的列表按新状态决定该单去留，避免卡片与筛选不符。
 */
export async function refreshExamOrderAfterAction(orderId: string | number, token: string, fresh?: ExamOrder) {
  await queryClient.invalidateQueries({ queryKey: ["exam-orders"], refetchType: "active" });
  await queryClient.invalidateQueries({ queryKey: ["exam-order-detail", String(orderId)], refetchType: "none" });
  const updated = fresh ?? (await fetchExamOrderDetail(token, String(orderId)));
  const keys = queryClient.getQueryCache().findAll({ queryKey: ["exam-orders"] });
  for (const { queryKey } of keys) {
    const filter = queryKey[3] as ExamOrderFilter;
    queryClient.setQueryData<InfiniteData<ExamOrderPage>>(queryKey, (data) => {
      if (!data) {
        return data;
      }
      return {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          records: page.records
            .filter((item) => {
              if (item.id !== updated.id) {
                return true;
              }
              return examFilterMatches(filter, updated.orderStatus ?? "");
            })
            .map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
        })),
      };
    });
  }
}
