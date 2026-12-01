import type { RoomGiftRecipient } from "@/features/gift/gift.api";

export const MAX_CHANNEL_GIFT_RECIPIENTS = 100;

/** 麦上成员优先，补齐麦位快照中的成员，其余在房成员保持原顺序。 */
export function channelGiftRecipients(
  members: readonly RoomGiftRecipient[],
  micRecipients: readonly RoomGiftRecipient[],
  senderId: string,
) {
  const byId = new Map(members.map((member) => [member.userId, member]));
  const ordered = new Map<string, RoomGiftRecipient>();
  for (const member of [...micRecipients, ...members]) {
    if (member.userId && member.userId !== senderId && !ordered.has(member.userId)) {
      ordered.set(member.userId, byId.get(member.userId) ?? member);
    }
  }
  return [...ordered.values()];
}

/** 与 PC 一致：全麦快捷项替换当前选择，取消时清空全部选择。 */
export function toggleChannelGiftMicGroup(selectedIds: readonly string[], micIds: readonly string[]) {
  const ids = [...new Set(micIds)];
  return ids.length > 0 && ids.every((id) => selectedIds.includes(id)) ? [] : ids;
}
