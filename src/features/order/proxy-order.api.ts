import { apiClient } from "@/core/network/api-client";

export type ProxyFilter = "all" | "matching" | "paid" | "cancelled" | "expired";

/** 指定派单记录的单个陪玩师明细（服务端新增的结构化字段，旧版本服务端不下发） */
export type ProxyOrderItem = {
  companionUserId?: string | number | null;
  companionNickname?: string | null;
  companionAvatar?: string | null;
  /** 下单时的服务完整展示名：游戏 / 模式 / 等级 / 服务名 */
  displayName?: string | null;
  gameName?: string | null;
  modeName?: string | null;
  /** 购买数量，按计价单位计（小时制为小时数，局制为局数） */
  quantity?: number | null;
  /** 计价单位快照：小时 / 局 */
  unitName?: string | null;
  unitPrice?: number | string | null;
  itemTotal?: number | string | null;
  surchargeAmount?: number | string | null;
};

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
  /** 指定派单的结构化明细，与 itemSummary 同源同序；旧版本服务端不下发，此时回退解析 itemSummary */
  items?: ProxyOrderItem[] | null;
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
