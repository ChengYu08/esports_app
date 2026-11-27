import { expect, it } from "vitest";
import { mergeChannelGiftRecords } from "./channel-gift-records";
import type { RoomGiftOrder } from "@/features/gift/gift.api";

const order: RoomGiftOrder = { id: "live", sender: { userId: "1", nickname: "A" }, recipients: [{ userId: "2", nickname: "B" }],
  gift: { giftId: "flower", name: "花", price: 1 }, quantity: 3, sentAt: 5000 };

it("接口历史与实时消息合并并按时间排序，同一赠送不重复", () => {
  const remote = { ...order, id: "remote", sentAt: 4000 };
  expect(mergeChannelGiftRecords([remote], [order, { ...order, id: "new", sentAt: 10000 }])).toEqual([
    remote, { ...order, id: "new", sentAt: 10000 },
  ]);
});

it("短时间内同数量两次赠送不会被一条历史记录同时吞掉", () => {
  const remote = { ...order, id: "remote" };
  expect(mergeChannelGiftRecords([remote], [order, { ...order, id: "second", sentAt: 5100 }])).toHaveLength(2);
});

it("收礼人不同或数量不同的订单分别展示", () => {
  expect(mergeChannelGiftRecords([{ ...order, id: "remote" }], [
    { ...order, quantity: 4 }, { ...order, id: "other", recipients: [{ userId: "3", nickname: "C" }] },
  ])).toHaveLength(3);
});
