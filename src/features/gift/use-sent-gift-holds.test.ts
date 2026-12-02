import { expect, it } from "vitest";

import type { ManagedGiftMessage, ManagedMessage } from "@/features/message/message-state";
import { groupSentGiftHolds } from "./use-sent-gift-holds";

function gift(id: string, sentAt: number, fields: Partial<ManagedGiftMessage> = {}): ManagedGiftMessage {
  return { id, sentAt, kind: "gift", senderName: "小泽", receiverName: "小菲", giftName: "墨镜", quantity: 1, isMine: true, status: "sent", time: "", ...fields };
}

it("同一次长按的成功订单在同一个位置累加到 ×3", () => {
  const first = gift("gift-order-1", 1000, { holdId: "hold-a" });
  const second = gift("gift-order-2", 2000, { holdId: "hold-a" });
  const third = gift("gift-order-3", 3000, { holdId: "hold-a" });
  for (const [index, messages] of [[first], [first, second], [first, second, third]].entries()) {
    expect(groupSentGiftHolds(messages, undefined)).toEqual([
      expect.objectContaining({ id: "gift-hold-hold-a", sentAt: 1000, quantity: index + 1 }),
    ]);
  }
  expect(first.quantity).toBe(1);
});

it("历史回传按本地订单分组，同款的另一次长按和单独赠送各自显示", () => {
  const first = gift("gift-order-1", 1000);
  const second = gift("gift-order-2", 2000);
  const manual = gift("gift-order-3", 3000, { quantity: 10 });
  const newHold = gift("gift-order-4", 4000);
  const received = gift("gift-order-5", 5000, { isMine: false });
  const text: ManagedMessage = { id: "text-1", sentAt: 1500, kind: "text", text: "你好", time: "", isMine: false, status: "sent" };
  const messages = [first, text, second, second, manual, newHold, received];
  const holds = { [first.id]: "a", [second.id]: "a", [newHold.id]: "b", [received.id]: "b" };

  expect(groupSentGiftHolds(messages, holds)).toEqual([
    { ...first, id: "gift-hold-a", quantity: 2 }, text, manual,
    { ...newHold, id: "gift-hold-b" }, received,
  ]);
});
