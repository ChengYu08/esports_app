import type { DispatchDraft, DispatchPreview, DispatchResult } from "./api/room-order.api";

export type PendingDispatch = { requestId: string; draft: DispatchDraft; quoteToken: string; ownerId: string; roomVersion: string };
export function checkDispatchPreview(preview: DispatchPreview): string | null {
  const rejected = preview.itemResults.find((item) => item.status !== "ACCEPTED");
  if (rejected || !preview.acceptedItemCount || !preview.quoteToken) {
    return rejected?.error?.message || "需求不可发起，请重新选择";
  }
  return null;
}
export function resolveDispatchResult(result: DispatchResult): { done: boolean; retry: boolean; message: string } {
  if (result.outcome === "PROCESSING") {
    return { done: false, retry: true, message: "发单结果确认中，请稍后重试" };
  }
  if (result.outcome === "REJECTED") {
    return { done: false, retry: false, message: result.error?.message || "发单未成功，请检查需求" };
  }
  if (!result.result?.invite?.inviteId) {
    return { done: false, retry: true, message: "发单结果待确认，请稍后重试" };
  }
  return { done: true, retry: false, message: "支付邀请已发送" };
}
