import { describe, expect, it } from "vitest";

import { parseRoomGiftMessage } from "./room-gift-message";

const payload = {
  messageId: "gift-room-app-123",
  roomId: "rong-room-2",
  sender: { userId: "1000000000000000021", nickname: "送礼人" },
  receivers: [{ user: { userId: "82", nickname: "收礼人" }, onMic: true }],
  gift: { giftId: "98", name: "玫瑰", staticResourceUrl: "https://example.test/gift.webp", animationSize: "SMALL", roomBubbleEnabled: true },
  quantity: 3,
  sentAt: "2026-11-24 12:00:00",
};

describe("房间礼物公屏消息", () => {
  it("解析融云普通消息并保留后端事件 ID", () => {
    const fields = { name: "GIFT_ROOM_INTERACTION", data: JSON.stringify(payload) };
    expect(parseRoomGiftMessage({ objectName: "RC:IWNormalMsg", rawData: JSON.stringify(fields) }, payload.roomId)).toMatchObject({
      id: payload.messageId, sender: { userId: payload.sender.userId }, recipients: [{ userId: "82" }],
      gift: { giftId: "98", iconUrl: "https://example.test/gift.webp", roomBubbleEnabled: true }, quantity: 3,
    });
  });

  it("过滤其他房间和缺少收礼人的消息", () => {
    const message = { identifier: "GIFT_ROOM_INTERACTION", fields: payload };
    expect(parseRoomGiftMessage(message, "another-room")).toBeNull();
    expect(parseRoomGiftMessage({ ...message, fields: { ...payload, receivers: [] } }, payload.roomId)).toBeNull();
  });
});
