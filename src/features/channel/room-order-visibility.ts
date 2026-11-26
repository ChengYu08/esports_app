import type { ChannelOrderInvite } from "./api/channel.api";

export function isDesignatedOrderCompanion(invite: ChannelOrderInvite, userId: string | number | null | undefined) {
  if (userId == null || invite.dispatchType !== "DESIGNATED") {
    return false;
  }
  return Boolean(invite.items?.some((item) => item.companionUserId != null && String(item.companionUserId) === String(userId)));
}

export function canViewRoomOrder(invite: ChannelOrderInvite, userId: string | number | null | undefined) {
  if (userId == null) {
    return false;
  }
  return String(invite.creatorUserId) === String(userId) || String(invite.buyerUserId) === String(userId) || isDesignatedOrderCompanion(invite, userId);
}
