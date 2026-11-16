import { useAuthStore } from "@esports/auth";
import { useInfiniteQuery } from "@tanstack/react-query";
import { fetchExamOrderPage } from "../exam-order.api";
import type { ExamOrderFilter, ExamRole } from "../exam-order-query";

export function useExamOrders(role: ExamRole, filter: ExamOrderFilter, active: boolean) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  return useInfiniteQuery({
    queryKey: ["exam-orders", userId, role, filter],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => fetchExamOrderPage(token!, role, filter, pageParam, signal),
    getNextPageParam: (page, pages) => page.hasMore ? pages.length + 1 : undefined,
    enabled: active && Boolean(token && userId),
  });
}
