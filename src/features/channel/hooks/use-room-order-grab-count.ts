import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";

import { fetchQuickMatchGrabList } from "@/features/match/api/match.api";

/** 房间和私聊卡片共用抢单人数查询，匹配进行中定时更新。 */
export function useRoomOrderGrabCount(requestNo: string | null | undefined, matching: boolean, enabled: boolean) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const query = useQuery({
    queryKey: ["room-order-grab-count", userId, requestNo],
    queryFn: ({ signal }) => fetchQuickMatchGrabList(requestNo!, token!, signal),
    enabled: Boolean(enabled && token && userId && requestNo),
    refetchInterval: matching ? 4000 : false,
    staleTime: 3000,
  });
  return query.data?.length;
}
