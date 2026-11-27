import type { RoomGiftOrder, RoomGiftRecipient } from "@/features/gift/gift.api";

export const GIFT_BUBBLE_MS = 3000;
export const GIFT_COMBO_MS = 10000;
export const GIFT_COMBO_DISPLAY_MS = 3600;
// 移动端按设计图从第二份显示，连续累计窗口仍与 PC 一致。
const GIFT_COMBO_MINIMUM = 2;

export type ChannelGiftNotice = {
  id: string;
  sender: RoomGiftRecipient;
  recipients: RoomGiftRecipient[];
  gift: RoomGiftOrder["gift"];
  quantity: number;
  sentAt: number;
};

export type ChannelGiftCombo = ChannelGiftNotice & {
  updatedAt: number;
};

export function getChannelGiftFeedback(orders: readonly RoomGiftOrder[]) {
  type RecipientNotice = Omit<ChannelGiftNotice, "recipients"> & { recipient: RoomGiftRecipient };
  const noticesByRecipient = new Map<string, RecipientNotice>();
  const combosByGroup = new Map<string, ChannelGiftCombo>();
  const notices: RecipientNotice[] = [];

  for (const { id, sender, recipients, gift, quantity, sentAt } of orders) {
    for (const recipient of recipients) {
      const key = JSON.stringify([sender.userId, recipient.userId, gift.giftId]);
      const notice = noticesByRecipient.get(key);
      if (notice && sentAt - notice.sentAt < GIFT_BUBBLE_MS) {
        notice.quantity += quantity;
      } else {
        const next = { id, sender, recipient, gift, quantity, sentAt };
        noticesByRecipient.set(key, next);
        notices.push(next);
      }

    }
    // 多人同送只累计一份数量；收礼组合变化后另起连击，与 PC 的组合键一致。
    const key = JSON.stringify([sender.userId, [...new Set(recipients.map(({ userId }) => userId))].sort(), gift.giftId]);
    const combo = combosByGroup.get(key);
    if (combo && sentAt < combo.updatedAt) {
      continue;
    }
    if (combo && sentAt - combo.updatedAt <= GIFT_COMBO_MS) {
      combo.quantity += quantity;
      combo.updatedAt = sentAt;
    } else {
      combosByGroup.set(key, { id: key, sender, recipients, gift, quantity, sentAt, updatedAt: sentAt });
    }
  }

  // 同笔赠送且合并后数量相同的收礼人用一张公屏卡片；单个目标续送时独立更新。
  const grouped = new Map<string, ChannelGiftNotice>();
  for (const { id, sender, recipient, gift, quantity, sentAt } of notices) {
    const key = JSON.stringify([id, quantity]);
    const group = grouped.get(key);
    if (group) {
      group.recipients.push(recipient);
    } else {
      grouped.set(key, { id: JSON.stringify([id, recipient.userId]), sender, recipients: [recipient], gift, quantity, sentAt });
    }
  }

  const groupedNotices = [...grouped.values()];
  return {
    notices: groupedNotices,
    bubbles: groupedNotices.filter(({ gift }) => gift.roomBubbleEnabled !== false),
    combos: [...combosByGroup.values()]
      .filter(({ quantity }) => quantity >= GIFT_COMBO_MINIMUM)
      .sort((left, right) => right.updatedAt - left.updatedAt),
  };
}
