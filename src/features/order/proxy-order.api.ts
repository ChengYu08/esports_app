import { apiClient } from "@/core/network/api-client";

export type ProxyFilter = "all" | "matching" | "paid" | "cancelled" | "expired";

export type ProxyOrderRecord = {
  bizNo: string;
  dispatchType: "MATCH" | "DESIGNATED";
  status: string;
  amount: number | string | null;
  createTime: string;
  expireTime: string | null;
  buyerUserId: string | number;
  quickMatchRequestNo: string | null;
  gameName?: string | null;
  modeName?: string | null;
  levelName?: string | null;
  serviceName?: string | null;
  quantity?: number | null;
  needVoice?: boolean | null;
  rankRequirement?: string | null;
  voiceRequirement?: string | null;
  remark?: string | null;
  creatorNickname?: string | null;
  buyerNickname?: string | null;
  itemSummary?: string | null;
  orderNo?: string | null;
};

export async function fetchProxyOrders(token: string, page: number, signal?: AbortSignal) {
  const response = await apiClient<{ code?: string; info?: string; data?: { records: ProxyOrderRecord[]; totalPages?: number; pages?: number } | null }>(
    "/client/v1/room-order/records/unified/page",
    { method: "POST", token, signal, body: { page, pageSize: 20, action: {} } },
  );
  if (response.code !== "SUCCESS" || !response.data) {
    throw new Error(response.info || "记录加载失败");
  }
  const records = response.data.records ?? [];
  return { records, hasMore: (response.data.totalPages ?? response.data.pages ?? (records.length === 20 ? page + 1 : page)) > page };
}
