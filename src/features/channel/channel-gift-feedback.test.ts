import { describe, expect, it } from "vitest";

import type { MockRoomGiftOrder } from "@/features/gift/gift.mock";

import { getChannelGiftFeedback } from "./channel-gift-feedback";

const sender = { userId: "1", nickname: "小泽" };
const first = { userId: "2", nickname: "小菲" };
const second = { userId: "3", nickname: "小周" };
const gift = { giftId: "flower", name: "红花", price: 1 };

function order(id: string, sentAt: number, quantity: number, recipients = [first]): MockRoomGiftOrder {
  return { id, sentAt, quantity, sender, recipients, gift };
}

describe("频道房送礼反馈", () => {
  it("三秒内按赠送双方和礼物合并，部分目标续送时只更新相应计数", () => {
    const initial = getChannelGiftFeedback([order("a", 1000, 2, [first, second])]);
    expect(initial.notices).toMatchObject([{ recipients: [first, second], quantity: 2 }]);
    const merged = getChannelGiftFeedback([
      order("a", 1000, 2, [first, second]),
      order("b", 3999, 3),
      order("c", 4000, 1),
    ]);
    expect(merged.notices).toMatchObject([
      { id: initial.notices[0].id, recipients: [first], sentAt: 1000, quantity: 5 },
      { recipients: [second], sentAt: 1000, quantity: 2 },
      { recipients: [first], sentAt: 4000, quantity: 1 },
    ]);
    expect(merged.bubbles).toEqual(merged.notices);
  });

  it("同一收礼人累计满十份触发连击，超过十秒重新计数", () => {
    const start = [
      order("a", 1000, 4, [first, second]),
      order("b", 11000, 6),
      { ...order("c", 11001, 8), sender: second },
    ];
    expect(getChannelGiftFeedback(start).combos).toMatchObject([{ recipient: first, quantity: 10, updatedAt: 11000 }]);
    expect(getChannelGiftFeedback([...start, order("d", 21001, 1)]).combos).toEqual([]);
  });

  it("关闭房间气泡的礼物仍进入公屏和连击", () => {
    const feedback = getChannelGiftFeedback([
      { ...order("a", 1000, 10), gift: { ...gift, roomBubbleEnabled: false } },
    ]);
    expect(feedback.notices).toHaveLength(1);
    expect(feedback.combos).toHaveLength(1);
    expect(feedback.bubbles).toEqual([]);
  });
});
