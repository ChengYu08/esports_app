import type { RoomGiftOrder, RoomGiftRecipient } from "@/features/gift/gift.api";

export const GIFT_BUBBLE_MS = 3000;
export const GIFT_COMBO_MS = 10000;
const GIFT_COMBO_MINIMUM = 10;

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

export function getChannelGiftCombos(orders: readonly RoomGiftOrder[], pending: readonly RoomGiftOrder[] = []) {
  const combosByGroup = new Map<string, ChannelGiftCombo>();

  function add({ sender, recipients, gift, quantity, sentAt }: RoomGiftOrder, provisional = false) {
    if (!recipients.length) {
      return;
    }
    // 多人同送只累计一份数量；收礼组合变化后另起连击。
    const key = JSON.stringify([sender.userId, [...new Set(recipients.map(({ userId }) => userId))].sort(), gift.giftId]);
    const combo = combosByGroup.get(key);
    if (combo && sentAt < combo.updatedAt) {
      // 本机待确认的点击仍可能早于先回来的广播，只补数量，不回退倒计时。
      if (provisional && combo.updatedAt - sentAt <= GIFT_COMBO_MS) {
        combo.quantity += quantity;
      }
      return;
    }
    if (combo && sentAt - combo.updatedAt <= GIFT_COMBO_MS) {
      combo.quantity += quantity;
      combo.updatedAt = sentAt;
    } else {
      combosByGroup.set(key, { id: key, sender, recipients, gift, quantity, sentAt, updatedAt: sentAt });
    }
  }

  for (const order of orders) {
    add(order);
  }
  if (pending.length) {
    const confirmedIds = new Set(orders.map(({ id }) => id));
    for (const order of pending) {
      if (!confirmedIds.has(order.id)) {
        add(order, true);
      }
    }
  }
  return [...combosByGroup.values()]
    .filter(({ quantity }) => quantity >= GIFT_COMBO_MINIMUM)
    .sort((left, right) => right.updatedAt - left.updatedAt);
}

export function getChannelGiftFeedback(orders: readonly RoomGiftOrder[]) {
  // 公屏和送礼记录都按成功订单逐笔展示，三秒合并只用于飘过的礼物气泡。
  const notices = orders.filter(({ recipients }) => recipients.length > 0);
  return {
    notices,
    bubbles: getChannelGiftBubbles(notices),
    combos: getChannelGiftCombos(orders),
  };
}

function getChannelGiftBubbles(orders: readonly RoomGiftOrder[]) {
  type RecipientBubble = Omit<ChannelGiftNotice, "recipients"> & { recipient: RoomGiftRecipient };
  const bubblesByRecipient = new Map<string, RecipientBubble>();
  const bubbles: RecipientBubble[] = [];

  for (const { id, sender, recipients, gift, quantity, sentAt } of orders) {
    for (const recipient of recipients) {
      const key = JSON.stringify([sender.userId, recipient.userId, gift.giftId]);
      const bubble = bubblesByRecipient.get(key);
      if (bubble && sentAt - bubble.sentAt < GIFT_BUBBLE_MS) {
        bubble.quantity += quantity;
      } else {
        const next = { id, sender, recipient, gift, quantity, sentAt };
        bubblesByRecipient.set(key, next);
        bubbles.push(next);
      }
    }
  }

  // 同笔赠送且合并后数量相同的收礼人共用一条气泡；单个目标续送时独立更新。
  const grouped = new Map<string, ChannelGiftNotice>();
  for (const { id, sender, recipient, gift, quantity, sentAt } of bubbles) {
    const key = JSON.stringify([id, quantity]);
    const group = grouped.get(key);
    if (group) {
      group.recipients.push(recipient);
    } else {
      grouped.set(key, { id: JSON.stringify([id, recipient.userId]), sender, recipients: [recipient], gift, quantity, sentAt });
    }
  }
  return [...grouped.values()].filter(({ gift }) => gift.roomBubbleEnabled !== false);
}
