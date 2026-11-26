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

describe("语聊房连送公屏提示", () => {
  it("持续连送超过三秒仍在原位置从 ×1 累加到 ×6，不修改原订单", () => {
    const firstOrder = order("a");
    let notices = appendRoomGiftNotice([], firstOrder, 1000);
    for (let count = 2; count <= 6; count += 1) {
      const previous = notices;
      notices = appendRoomGiftNotice(notices, order(String(count), { sentAt: count * 1000 }), count * 1000);
      expect(notices).toMatchObject([{ id: "a", sentAt: 1000, quantity: count }]);
      expect(previous[0].quantity).toBe(count - 1);
    }
    expect(firstOrder.quantity).toBe(1);
  });

  it("按最后一次赠送刷新三秒窗口，到达边界时新建提示", () => {
    let notices = appendRoomGiftNotice([], order("a"), 1000);
    notices = appendRoomGiftNotice(notices, order("b"), 3999);
    notices = appendRoomGiftNotice(notices, order("c"), 6999);
    expect(notices).toMatchObject([{ id: "a", quantity: 2 }, { id: "c", quantity: 1 }]);
  });

  it("不同送礼人、礼物或收礼人集合各自计数，交错的同组消息继续累加", () => {
    const initial = order("a");
    let notices = appendRoomGiftNotice([], initial, 1000);
    notices = appendRoomGiftNotice(notices, order("other-sender", { sender: second }), 1200);
    notices = appendRoomGiftNotice(notices, order("other-gift", { gift: { ...initial.gift, giftId: "99" } }), 1400);
    notices = appendRoomGiftNotice(notices, order("other-receiver", { recipients: [second] }), 1600);
    notices = appendRoomGiftNotice(notices, order("more-receivers", { recipients: [first, second] }), 1800);
    notices = appendRoomGiftNotice(notices, order("b"), 2000);
    expect(notices.map(({ id, quantity }) => [id, quantity])).toEqual([
      ["a", 2], ["other-sender", 1], ["other-gift", 1], ["other-receiver", 1], ["more-receivers", 1],
    ]);
  });

  it("多人赠送按每人实际份数累加，收礼人顺序变化不拆行", () => {
    const recipients = [second, first];
    let notices = appendRoomGiftNotice([], order("a", { recipients: [first, second], quantity: 3 }), 1000);
    notices = appendRoomGiftNotice(notices, order("b", { recipients, quantity: 5 }), 2000);
    expect(notices).toMatchObject([{ id: "a", recipients: [first, second], quantity: 8 }]);
    expect(recipients).toEqual([second, first]);
  });

  it("消息时间乱序或客户端与服务器存在时差仍按接收间隔合并", () => {
    let notices = appendRoomGiftNotice([], order("a", { sentAt: 3600000 }), 1000);
    notices = appendRoomGiftNotice(notices, order("b", { sentAt: 2000 }), 2000);
    notices = appendRoomGiftNotice(notices, order("c", { sentAt: 1000 }), 3000);
    expect(notices).toMatchObject([{ id: "a", sentAt: 3600000, quantity: 3 }]);
  });

  it("最多保留八十条提示，淘汰旧提示后仍能续加当前提示", () => {
    let notices: RoomGiftNotice[] = [];
    for (let index = 0; index < 81; index += 1) {
      notices = appendRoomGiftNotice(notices, order(String(index)), index * 3000);
    }
    notices = appendRoomGiftNotice(notices, order("next"), 241000);
    expect(notices).toHaveLength(80);
    expect(notices[0].id).toBe("1");
    expect(notices[79]).toMatchObject({ id: "80", quantity: 2 });
  });
});
