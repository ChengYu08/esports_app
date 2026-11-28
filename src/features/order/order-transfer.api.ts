import { apiClient } from "@/core/network/api-client";
import type { TransferReason } from "./order-transfer";

const BASE = "/client/v1/orderTransfer";
type Envelope<T> = { code?: string; info?: string; data?: T };

export type TransferSupportMember = {
  userId: string;
  nickname?: string;
  headImage?: string | null;
  onlineStatus?: number;
};

export type TransferTask = {
  transferId: string;
  roundId: string;
  orderId: string;
  orderNo?: string;
  orderTitle?: string;
  gameName?: string;
  companionClubId?: string | number | null;
  multiCompanion?: boolean;
  multiCompanionCount?: number | null;
  buyerNickname?: string;
  remark?: string;
  quantity?: number;
  billingUnitName?: string;
  price?: number | string;
  totalPrice?: number | string;
  roundType?: "PUBLIC" | "DESIGNATED";
  taskStatus: "PENDING" | "ACCEPTED" | "REJECTED";
  canReject?: boolean;
  expireTime?: string;
  publishTime?: string;
};

function requireSuccess<T>(response: Envelope<T>, message: string) {
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || message);
  }
  return response.data;
}

export async function fetchTransferSupport(orderId: string, token: string, signal?: AbortSignal) {
  const response = await apiClient<Envelope<TransferSupportMember[]>>(
    `${BASE}/applicationSupportMembers?orderId=${encodeURIComponent(orderId)}`,
    { token, signal },
  );
  const members = requireSuccess(response, "售后客服加载失败") ?? [];
  return members.map((member) => ({ ...member, userId: String(member.userId) }));
}

export async function issueClubTransferAccess(params: { orderId?: string; orderNo?: string }, token: string, signal?: AbortSignal) {
  const query = [params.orderId ? `orderId=${encodeURIComponent(params.orderId)}` : "", params.orderNo ? `orderNo=${encodeURIComponent(params.orderNo)}` : ""].filter(Boolean).join("&");
  const response = await apiClient<Envelope<{ code: string; orderId: string }>>(`${BASE}/clubAccessCode?${query}`, { token, signal });
  const data = requireSuccess(response, "后台访问码签发失败");
  if (!data?.code || !data.orderId) {
    throw new Error("后台访问码签发失败");
  }
  return { code: data.code, orderId: String(data.orderId) };
}

export async function applyOrderTransfer(action: {
  orderId: string;
  customerServiceUserId: string;
  reasonCode: TransferReason;
  reasonDescription?: string;
}, token: string) {
  const response = await apiClient<Envelope<unknown>>(`${BASE}/apply`, {
    method: "POST", body: { action }, token,
  });
  requireSuccess(response, "转单申请提交失败");
}

export async function fetchTransferTasks(page: number, token: string, signal?: AbortSignal) {
  const pageSize = 20;
  const response = await apiClient<Envelope<{ records?: TransferTask[]; total?: number }>>(`${BASE}/taskPageList`, {
    method: "POST", body: { page, pageSize, action: { taskType: "ALL" } }, token, signal,
  });
  const data = requireSuccess(response, "转单任务加载失败");
  const records = data?.records ?? [];
  const items = records.map((record) => ({
    ...record,
    orderId: String(record.orderId),
    transferId: String(record.transferId),
    roundId: String(record.roundId),
  }));
  return {
    items,
    hasMore: data?.total != null ? page * pageSize < data.total : records.length === pageSize,
  };
}

export async function respondToTransferTask(decision: "accept" | "reject", task: TransferTask, token: string, companionUserIds?: number[]) {
  const response = await apiClient<Envelope<unknown>>(`${BASE}/${decision}`, {
    method: "POST", token, body: { action: {
      transferId: task.transferId,
      roundId: task.roundId,
      ...(decision === "accept" && companionUserIds !== undefined ? { companionUserIds } : {}),
    } },
  });
  requireSuccess(response, decision === "accept" ? "转单接单失败" : "转单拒单失败");
}
