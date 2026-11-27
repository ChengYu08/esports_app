import { useQuery } from "@tanstack/react-query";

import { fetchClubChannelDirectory } from "../api/channel.api";

/**
 * 俱乐部频道目录：返回非 null 即开通了频道大厅（控制「频道大厅」Tab 展示，并与底部「接待派单」按钮互斥）。
 * 公开接口游客可查；查询失败按未开启处理（data 为 undefined），不阻断俱乐部页主功能。
 */
export function useClubChannelDirectory(clubId?: string) {
  return useQuery({
    queryKey: ["club-channel-directory", clubId],
    queryFn: ({ signal }) => fetchClubChannelDirectory(clubId as string, signal),
    enabled: Boolean(clubId),
    staleTime: 30_000,
  });
}
