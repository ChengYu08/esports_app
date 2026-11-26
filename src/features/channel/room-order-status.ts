import type { ChannelOrderInvite } from "./api/channel.api";
import { parseServerDateTime } from "@/shared/time/server-date";

export function roomOrderPresentation(invite: ChannelOrderInvite, elapsedMs: number) {
  const deadline = invite.tradeStatus === "PENDING_PAY" ? invite.payDeadline : invite.expireTime;
  const remainingMs = parseServerDateTime(deadline || "") - parseServerDateTime(invite.serverTime || "") - elapsedMs;
  const remaining = Number.isFinite(remainingMs) ? Math.max(0, Math.ceil(remainingMs / 1000)) : null;
  if (invite.tradeStatus === "PAID" || invite.inviteStatus === "PAID") {
    return { title: "订单已支付", remaining, payable: false };
  }
  if (invite.tradeStatus === "RECONCILING") {
    return { title: "订单核对中", remaining, payable: false };
  }
  if (invite.matchStatus === "CANCELLED" || invite.inviteStatus === "CANCELLED") {
    return { title: "派单已取消", remaining, payable: false };
  }
  const activeMatch = invite.dispatchType === "MATCH" && (invite.matchStatus === "MATCHING" || invite.matchStatus === "ORDERED") && invite.tradeStatus !== "CLOSED";
  if ((!activeMatch && (["EXPIRED", "INVALIDATED"].includes(invite.inviteStatus || "") || remaining === 0)) || invite.matchStatus === "EXPIRED") {
    return { title: "订单已失效", remaining, payable: false };
  }
  if (invite.matchStatus === "MATCHING") {
    return { title: "派单匹配中", remaining, payable: false };
  }
  if (invite.dispatchType === "MATCH" && invite.matchStatus === "ORDERED") {
    return { title: "订单待支付", remaining, payable: false };
  }
  if (invite.tradeStatus === "RECONCILING" || invite.tradeStatus === "CLOSED") {
    return { title: invite.tradeStatus === "CLOSED" ? "订单已关闭" : "订单核对中", remaining, payable: false };
  }
  return { title: "订单待支付", remaining, payable: Boolean(invite.actions?.includes("PAY") && remaining !== null && remaining > 0) };
}
