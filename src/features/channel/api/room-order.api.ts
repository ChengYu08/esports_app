import { apiClient } from "@/core/network/api-client";

type Envelope<T> = { code?: string; info?: string; data?: T | null };
export type DispatchMember = { userId: string; nickname: string; avatar: string | null; canOrder: boolean; unavailableReason: string | null };
export type DispatchContext = { roomId: string; clubId: string; canDispatch: boolean; maxItems: number; maxQuantityPerItem: number };
export type DispatchService = { companionServiceId: string; gameId: string; displayName: string; unitName: string; unitPrice: string; maxQuantity: number };
export type DispatchDraft = { roomId: string; buyerUserId: string; items: { clientItemId: string; companionUserId: string; companionServiceId: string; quantity: number; serviceHours: number; surchargeAmount?: number; urgent: number; rankRequirement: string }[]; remark: string; rankRequirement: string };
export type DispatchPreview = { quoteToken: string; itemResults: { clientItemId: string; status: string; error: { message: string } | null }[]; acceptedItemCount: number; totalAmount: string };
export type DispatchResult = { outcome: "PROCESSING" | "SUCCEEDED" | "REJECTED"; error: { message: string } | null; result: { invite: { inviteId: string } | null } | null };
export type RoomOrderRecharge = { intentId: string; rechargeStatus: string | null; autoPayStatus: string; orderStr: string | null; qrCode: string | null; payUrl?: string | null; moneyAmount?: string; starAmount?: string; serverTime?: string; autoPayDeadline?: string; expireTime?: number | null; lastError?: { errorCode?: string; message?: string } | null };
export type RoomOrderRechargeCommand = { requestId: string; expectedVersion: number; moneyAmount: string; payChannel: string; payWay: string };
async function request<T>(path: string, token: string, action?: object): Promise<T> {
  const response = await apiClient<Envelope<T>>(`/client/v1/room-order${path}`, { method: action ? "POST" : "GET", token, ...(action ? { body: { action } } : {}) });
  if (response.code !== "SUCCESS" || response.data == null) {
    throw new Error(response.info || "请求失败，请稍后重试");
  }
  return response.data;
}
const roomPath = (id: string) => `/rooms/${encodeURIComponent(id)}`;
export const roomOrderApi = {
  context: (id: string, token: string) => request<DispatchContext>(`${roomPath(id)}/context`, token),
  members: (id: string, token: string, kind: "buyers" | "companions", cursor?: string) => request<{ items: DispatchMember[]; nextCursor: string | null }>(`${roomPath(id)}/${kind}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, token),
  catalog: (id: string, userId: string, token: string) => request<{ items: DispatchService[] }>(`${roomPath(id)}/companions/${encodeURIComponent(userId)}/catalog`, token),
  preview: (draft: DispatchDraft, token: string) => request<DispatchPreview>("/invites/preview", token, draft),
  create: (requestId: string, quoteToken: string, draft: DispatchDraft, token: string) => request<DispatchResult>("/invites", token, { requestId, quoteToken, draft }),
  pay: (inviteId: string, token: string, command: { requestId: string; expectedVersion: number }) => request<{ outcome: "PROCESSING" | "SUCCEEDED" | "REJECTED"; result: unknown; error: { errorCode?: string; message: string } | null }>(`/invites/${encodeURIComponent(inviteId)}/pay`, token, command),
  createRecharge: (inviteId: string, token: string, command: RoomOrderRechargeCommand) => request<{ outcome: "PROCESSING" | "SUCCEEDED" | "REJECTED"; result: RoomOrderRecharge | null; error: { errorCode?: string; message: string } | null }>(`/invites/${encodeURIComponent(inviteId)}/recharges`, token, command),
  recharge: (intentId: string, token: string) => request<RoomOrderRecharge>(`/recharges/${encodeURIComponent(intentId)}`, token),
};
