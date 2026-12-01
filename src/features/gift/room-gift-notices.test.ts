import { describe, expect, it } from "vitest";

import type { RoomGiftOrder } from "./gift.api";
import { appendRoomGiftNotice, type RoomGiftNotice } from "./room-gift-notices";

const first = { userId: "71", nickname: "小菲" };
const second = { userId: "82", nickname: "小周" };

function order(id: string, fields: Partial<RoomGiftOrder> = {}): RoomGiftOrder {
  return {
    id, sender: { userId: "52", nickname: "小泽" }, recipients: [first],
    gift: { giftId: "42", name: "玫瑰", price: 50 }, quantity: 1, sentAt: 1000, ...fields,
  };
}

describe("语聊房逐笔送礼公屏提示", () => {
  it("持续连送保留六条独立消息，不修改之前的提示和原订单", () => {
    const firstOrder = order("a");
    let notices = appendRoomGiftNotice([], firstOrder, 1000);
    for (let count = 2; count <= 6; count += 1) {
      const previous = notices;
      notices = appendRoomGiftNotice(notices, order(String(count), { sentAt: count * 1000 }), count * 1000);
      expect(notices).toHaveLength(count);
      expect(notices.at(-1)).toMatchObject({ id: String(count), sentAt: count * 1000, quantity: 1 });
      expect(notices[0]).toBe(previous[0]);
      expect(previous).toHaveLength(count - 1);
    }
    expect(firstOrder.quantity).toBe(1);
  });

  it("三秒内连续赠送两笔五份仍显示两条 ×5，不合并为 ×10", () => {
    let notices = appendRoomGiftNotice([], order("a", { quantity: 5 }), 1000);
    notices = appendRoomGiftNotice(notices, order("b", { quantity: 5 }), 2000);
    expect(notices).toMatchObject([{ id: "a", quantity: 5 }, { id: "b", quantity: 5 }]);
  });

  it("不同组合交错送礼时仍按订单顺序追加，同组消息也不覆盖之前的位置", () => {
    const initial = order("a");
    let notices = appendRoomGiftNotice([], initial, 1000);
    notices = appendRoomGiftNotice(notices, order("other-sender", { sender: second }), 1200);
    notices = appendRoomGiftNotice(notices, order("other-gift", { gift: { ...initial.gift, giftId: "99" } }), 1400);
    notices = appendRoomGiftNotice(notices, order("other-receiver", { recipients: [second] }), 1600);
    notices = appendRoomGiftNotice(notices, order("more-receivers", { recipients: [first, second] }), 1800);
    notices = appendRoomGiftNotice(notices, order("b"), 2000);
    expect(notices.map(({ id, quantity }) => [id, quantity])).toEqual([
      ["a", 1], ["other-sender", 1], ["other-gift", 1], ["other-receiver", 1], ["more-receivers", 1], ["b", 1],
    ]);
  });

  it("多人赠送保留每笔实际数量和收礼人，不因相同收礼人集合合并订单", () => {
    const recipients = [second, first];
    let notices = appendRoomGiftNotice([], order("a", { recipients: [first, second], quantity: 3 }), 1000);
    notices = appendRoomGiftNotice(notices, order("b", { recipients, quantity: 5 }), 2000);
    expect(notices).toMatchObject([
      { id: "a", recipients: [first, second], quantity: 3 },
      { id: "b", recipients: [second, first], quantity: 5 },
    ]);
    expect(recipients).toEqual([second, first]);
  });

  it("消息乱序或存在时差时保留每笔服务端时间，供消息页独立排序", () => {
    let notices = appendRoomGiftNotice([], order("a", { sentAt: 3600000 }), 1000);
    notices = appendRoomGiftNotice(notices, order("b", { sentAt: 2000 }), 2000);
    notices = appendRoomGiftNotice(notices, order("c", { sentAt: 1000 }), 3000);
    expect(notices).toMatchObject([
      { id: "a", sentAt: 3600000, quantity: 1 },
      { id: "b", sentAt: 2000, quantity: 1 },
      { id: "c", sentAt: 1000, quantity: 1 },
    ]);
  });

  it("最多保留八十条独立提示，继续赠送时淘汰最旧的一笔", () => {
    let notices: RoomGiftNotice[] = [];
    for (let index = 0; index < 81; index += 1) {
      notices = appendRoomGiftNotice(notices, order(String(index)), index * 3000);
    }
    notices = appendRoomGiftNotice(notices, order("next"), 241000);
    expect(notices).toHaveLength(80);
    expect(notices[0].id).toBe("2");
    expect(notices[79]).toMatchObject({ id: "next", quantity: 1 });
  });
});
