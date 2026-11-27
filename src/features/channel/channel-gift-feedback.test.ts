import { describe, expect, it } from "vitest";

import type { RoomGiftOrder } from "@/features/gift/gift.api";

import { getChannelGiftFeedback } from "./channel-gift-feedback";

const sender = { userId: "1", nickname: "小泽" };
const first = { userId: "2", nickname: "小菲" };
const second = { userId: "3", nickname: "小周" };
const gift = { giftId: "flower", name: "红花", price: 1 };

function order(id: string, sentAt: number, quantity: number, recipients = [first]): RoomGiftOrder {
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

  it("同一收礼人累计两份触发连击，超过十秒重新计数", () => {
    const start = [
      order("a", 1000, 1),
      order("b", 11000, 1),
      { ...order("c", 11001, 1), sender: second },
    ];
    expect(getChannelGiftFeedback(start).combos).toMatchObject([{ recipients: [first], quantity: 2, updatedAt: 11000 }]);
    expect(getChannelGiftFeedback([...start, order("d", 21001, 1)]).combos).toEqual([]);
  });

  it("单份只显示公屏，第二份起显示连击，继续赠送更新同一条数量", () => {
    const firstOrder = order("a", 1000, 1);
    expect(getChannelGiftFeedback([firstOrder]).combos).toEqual([]);
    const pair = [firstOrder, order("b", 2000, 1)];
    const initial = getChannelGiftFeedback(pair).combos;
    expect(initial).toMatchObject([{ quantity: 2 }]);
    expect(getChannelGiftFeedback([...pair, order("c", 3000, 1)]).combos)
      .toMatchObject([{ id: initial[0].id, quantity: 3, updatedAt: 3000 }]);
    expect(getChannelGiftFeedback([order("batch", 4000, 3)]).combos).toMatchObject([{ quantity: 3 }]);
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


it("多人连击按收礼组合累计，顺序不影响计数且不乘人数", () => {
  const feedback = getChannelGiftFeedback([
    order("a", 1000, 1, [first, second]), order("b", 11000, 1, [second, first]),
  ]);
  expect(feedback.combos).toHaveLength(1);
  expect(feedback.combos[0].quantity).toBe(2);
  expect(getChannelGiftFeedback([order("a", 1000, 1, [first, second]), order("b", 2000, 1)]).combos).toEqual([]);
});

it("乱序到达的旧消息不使连击倒退或重复累计", () => {
  const feedback = getChannelGiftFeedback([order("a", 2000, 10), order("b", 1000, 1)]);
  expect(feedback.combos[0]).toMatchObject({ quantity: 10, updatedAt: 2000 });
});
