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
  it("解析 iOS 原生 SDK 的自定义消息字段", () => {
    expect(parseRoomGiftMessage({ identifier: "GIFT_ROOM_INTERACTION", fields: payload }, payload.roomId)).toMatchObject({
      id: payload.messageId, sender: { userId: payload.sender.userId }, recipients: [{ userId: "82" }], quantity: 3,
    });
  });

  it("解析 Android 原生 SDK 转成字符串的嵌套字段", () => {
    const fields = Object.fromEntries(Object.entries(payload).map(([key, value]) => [
      key, typeof value === "string" ? value : JSON.stringify(value),
    ]));
    expect(parseRoomGiftMessage({ identifier: "GIFT_ROOM_INTERACTION", fields }, payload.roomId)).toMatchObject({
      id: payload.messageId, sender: { userId: payload.sender.userId }, recipients: [{ userId: "82" }],
      gift: { giftId: "98", animationSize: "SMALL", roomBubbleEnabled: true }, quantity: 3,
    });
  });

  it("解析原生普通消息的 msgType 与 msgFields 封装", () => {
    expect(parseRoomGiftMessage({ objectName: "RC:IWNormalMsg", rawData: JSON.stringify({
      msgType: "GIFT_ROOM_INTERACTION", msgFields: payload,
    }) }, payload.roomId)).toMatchObject({ id: payload.messageId, quantity: 3 });
  });

  it("拒绝损坏的收礼人字段", () => {
    expect(parseRoomGiftMessage({ identifier: "GIFT_ROOM_INTERACTION", fields: {
      ...payload, receivers: "not-json",
    } }, payload.roomId)).toBeNull();
  });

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
