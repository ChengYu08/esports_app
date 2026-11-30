import { describe, expect, it } from "vitest";

import type { RoomGiftOrder } from "@/features/gift/gift.api";

import { getChannelGiftCombos, getChannelGiftFeedback } from "./channel-gift-feedback";
import { mergeChannelGiftRecords } from "./channel-gift-records";

const sender = { userId: "1", nickname: "小泽" };
const first = { userId: "2", nickname: "小菲" };
const second = { userId: "3", nickname: "小周" };
const gift = { giftId: "flower", name: "红花", price: 1 };

function order(id: string, sentAt: number, quantity: number, recipients = [first]): RoomGiftOrder {
  return { id, sentAt, quantity, sender, recipients, gift };
}

describe("频道房送礼反馈", () => {
  it("连续送礼在公屏和记录中逐笔展示，气泡仍按三秒合并", () => {
    const orders = [
      order("a", 1000, 5, [first, second]),
      order("b", 1000, 5),
      order("c", 3999, 10),
      order("d", 4000, 1),
    ];
    const feedback = getChannelGiftFeedback(orders);
    expect(feedback.notices).toEqual(orders);
    expect(feedback.notices).toEqual(mergeChannelGiftRecords([], orders));
    expect(feedback.bubbles).toMatchObject([
      { recipients: [first], sentAt: 1000, quantity: 20 },
      { recipients: [second], sentAt: 1000, quantity: 5 },
      { recipients: [first], sentAt: 4000, quantity: 1 },
    ]);
    expect(feedback.combos).toMatchObject([{ recipients: [first], quantity: 16, updatedAt: 4000 }]);
  });

  it("同一收礼人累计十份触发连击，超过十秒重新计数", () => {
    const start = [
      order("a", 1000, 9),
      order("b", 11000, 1),
      { ...order("c", 11001, 1), sender: second },
    ];
    expect(getChannelGiftFeedback(start).combos).toMatchObject([{ recipients: [first], quantity: 10, updatedAt: 11000 }]);
    expect(getChannelGiftFeedback([...start, order("d", 21001, 1)]).combos).toEqual([]);
  });

  it("九份只显示公屏，第十份起显示连击，继续赠送更新同一条数量", () => {
    const firstOrder = order("a", 1000, 9);
    expect(getChannelGiftFeedback([firstOrder]).combos).toEqual([]);
    const pair = [firstOrder, order("b", 2000, 1)];
    const initial = getChannelGiftFeedback(pair).combos;
    expect(initial).toMatchObject([{ quantity: 10 }]);
    expect(getChannelGiftFeedback([...pair, order("c", 3000, 1)]).combos)
      .toMatchObject([{ id: initial[0].id, quantity: 11, updatedAt: 3000 }]);
    expect(getChannelGiftFeedback([order("batch", 4000, 10)]).combos).toMatchObject([{ quantity: 10 }]);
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
    order("a", 1000, 9, [first, second]), order("b", 11000, 1, [second, first]),
  ]);
  expect(feedback.combos).toHaveLength(1);
  expect(feedback.combos[0].quantity).toBe(10);
  expect(getChannelGiftFeedback([order("a", 1000, 9, [first, second]), order("b", 2000, 1)]).combos).toEqual([]);
});

it("乱序到达的旧消息不使连击倒退或重复累计", () => {
  const feedback = getChannelGiftFeedback([order("a", 2000, 10), order("b", 1000, 1)]);
  expect(feedback.combos[0]).toMatchObject({ quantity: 10, updatedAt: 2000 });
});

it("待确认点击即时累计，确认按订单去重，部分成功按实际收礼组合替换", () => {
  const confirmed = order("a", 1000, 9, [first, second]);
  const pending = order("b", 1500, 1, [first, second]);
  expect(getChannelGiftCombos([confirmed], [pending])).toMatchObject([{ quantity: 10, updatedAt: 1500 }]);
  expect(getChannelGiftCombos([confirmed, pending], [pending])).toMatchObject([{ quantity: 10, updatedAt: 1500 }]);
  expect(getChannelGiftCombos([confirmed, { ...pending, recipients: [first] }], [pending])).toEqual([]);
  expect(getChannelGiftCombos([confirmed], [])).toEqual([]);
});
