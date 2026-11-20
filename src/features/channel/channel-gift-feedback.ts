import type { MockRoomGiftOrder, RoomGiftRecipient } from "@/features/gift/gift.mock";

export const GIFT_BUBBLE_MS = 3000;
export const GIFT_COMBO_MS = 10000;
const GIFT_COMBO_MINIMUM = 10;

export type ChannelGiftNotice = {
  id: string;
  sender: RoomGiftRecipient;
  recipients: RoomGiftRecipient[];
  gift: MockRoomGiftOrder["gift"];
  quantity: number;
  sentAt: number;
};

export type ChannelGiftCombo = Omit<ChannelGiftNotice, "recipients"> & {
  recipient: RoomGiftRecipient;
  updatedAt: number;
};

export function getChannelGiftFeedback(orders: readonly MockRoomGiftOrder[]) {
  const noticesByRecipient = new Map<string, ChannelGiftCombo>();
  const combosByRecipient = new Map<string, ChannelGiftCombo>();
  const notices: ChannelGiftCombo[] = [];

  for (const { id, sender, recipients, gift, quantity, sentAt } of orders) {
    for (const recipient of recipients) {
      const key = JSON.stringify([sender.userId, recipient.userId, gift.giftId]);
      const notice = noticesByRecipient.get(key);
      if (notice && sentAt - notice.sentAt < GIFT_BUBBLE_MS) {
        notice.quantity += quantity;
      } else {
        const next = { id, sender, recipient, gift, quantity, sentAt, updatedAt: sentAt };
        noticesByRecipient.set(key, next);
        notices.push(next);
      }

      const combo = combosByRecipient.get(key);
      if (combo && sentAt - combo.updatedAt <= GIFT_COMBO_MS) {
        combo.quantity += quantity;
        combo.updatedAt = sentAt;
      } else {
        combosByRecipient.set(key, { id: key, sender, recipient, gift, quantity, sentAt, updatedAt: sentAt });
      }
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
    combos: [...combosByRecipient.values()]
      .filter(({ quantity }) => quantity >= GIFT_COMBO_MINIMUM)
      .sort((left, right) => right.updatedAt - left.updatedAt),
  };
}
