import { describe, expect, it } from "vitest";

import { mapRongMessage, messagePreview, type RongSdkMessage } from "./chat-message";
import { parseOrderNotifyPopup } from "./rongcloud-commands";

const enums = { image: 4, send: 0 };

describe("server system notifications", () => {
  it.each<RongSdkMessage>([
    { identifier: "TEXT_NOTIFY_MSG", fields: { commandName: "TEXT_NOTIFY_MSG", content: "您的实名认证已通过" } },
    { messageIdentifier: "TEXT_NOTIFY_MSG", fields: { content: "您的实名认证已通过" } },
    { objectName: "TEXT_NOTIFY_MSG", rawData: JSON.stringify({ commandName: "TEXT_NOTIFY_MSG", content: "您的实名认证已通过" }) },
  ])("renders platform notifications with business fields decoded by the SDK: %j", (body) => {
    expect(mapRongMessage({ ...body, messageUId: "platform-decoded-1", direction: 1 }, enums)).toMatchObject({
      id: "platform-decoded-1", kind: "markdown", text: "您的实名认证已通过", isMine: false,
    });
  });

  it.each([
    { messageIdentifier: "RC:CustomMsg", fields: { name: "TEXT_NOTIFY_MSG", data: JSON.stringify({ content: "您的实名认证已通过" }) } },
    { objectName: "RC:CustomMsg", rawData: JSON.stringify({ name: "TEXT_NOTIFY_MSG", data: JSON.stringify({ content: "您的实名认证已通过" }) }) },
  ])("renders platform notification content from the native SDK: %j", (body) => {
    const message: RongSdkMessage = { ...body, messageUId: "platform-1", direction: 1 };
    expect(mapRongMessage(message, enums)).toMatchObject({
      id: "platform-1", kind: "markdown", text: "您的实名认证已通过", isMine: false,
    });
  });

  it("recovers order cards returned as unknown messages by an older native session", () => {
    const message = {
      messageUId: "order-raw-1",
      objectName: "RC:CustomMsg",
      rawData: JSON.stringify({
        name: "ORDER_NOTIFY",
        data: JSON.stringify({ title: "订单已接单", orderNo: "PZ20261016001", gameName: "王者荣耀" }),
      }),
      direction: 1,
    };
    expect(mapRongMessage(message, enums)).toMatchObject({
      id: "order-raw-1", kind: "orderNotify", title: "订单已接单",
      orderNo: "PZ20261016001", gameName: "王者荣耀", isMine: false,
    });
  });

  it("does not turn transient command messages into chat notifications", () => {
    const message = {
      objectName: "RC:CmdMsg",
      rawData: JSON.stringify({ name: "ORDER_NOTIFY", data: JSON.stringify({ title: "订单已支付" }) }),
    };
    expect(mapRongMessage(message, enums)).toBeNull();
  });

  it("ignores malformed custom payloads without throwing", () => {
    const message = { objectName: "RC:CustomMsg", rawData: "{broken" };
    expect(mapRongMessage(message, enums)).toBeNull();
  });

  it("prefers the notification body over a flat fallback when both are present", () => {
    expect(mapRongMessage({
      messageIdentifier: "RC:CustomMsg",
      fields: {
        name: "TEXT_NOTIFY_MSG",
        content: "通知摘要",
        data: JSON.stringify({ content: "您的实名认证已通过" }),
      },
    }, enums)).toMatchObject({ kind: "markdown", text: "您的实名认证已通过" });
  });

  it("keeps quick match cancellation notices as markdown like the PC client", () => {
    const content = "### 快速匹配取消通知\n\n您发起的快速匹配，因30分钟未确认自动取消。\n\n开始匹配单号: QM2114996677449506818\n时间: 2026-10-27 16:54:37";
    expect(mapRongMessage({
      messageIdentifier: "RC:CustomMsg",
      fields: { name: "TEXT_NOTIFY_MSG", data: JSON.stringify({ content }) },
    }, enums)).toMatchObject({ kind: "markdown", text: content });
    expect(messagePreview({ id: "1", kind: "markdown", text: content, time: "", isMine: false }))
      .toBe("快速匹配取消通知\n\n您发起的快速匹配，因30分钟未确认自动取消。\n\n开始匹配单号: QM2114996677449506818\n时间: 2026-10-27 16:54:37");
  });

  it("falls back to [通知] when a markdown message only contains markers", () => {
    expect(messagePreview({ id: "1", kind: "markdown", text: "### **", time: "", isMine: false })).toBe("[通知]");
  });

  it("盼享卡审核通知保留原正文，会话摘要隐藏样式标签", () => {
    const content = '### 盼享卡通知\n\n盼享卡<u style="text-decoration: underline dashed;"><strong>已通过审核</strong></u>，请前往后台上架。';
    const message = mapRongMessage({
      messageIdentifier: "RC:CustomMsg",
      fields: { name: "TEXT_NOTIFY_MSG", data: JSON.stringify({ content }) },
    }, enums);
    expect(message).toMatchObject({ kind: "markdown", text: content });
    expect(messagePreview(message!)).toBe("盼享卡通知\n\n盼享卡已通过审核，请前往后台上架。");
  });

  it("ignores non-text notification content", () => {
    expect(mapRongMessage({
      identifier: "TEXT_NOTIFY_MSG",
      fields: { content: { invalid: true } },
    }, enums)).toBeNull();
  });
});

describe("order assistant history messages", () => {
  it("保留客服转单通知的老板资料", () => {
    const message = mapRongMessage({ name: "ORDER_NOTIFY", data: {
      transferNotifyType: "APPLIED", buyerUserId: "10001", buyerNickname: "老板", buyerHeadImage: "https://example.com/avatar.png",
    } }, enums);
    expect(message).toMatchObject({ buyerUserId: "10001", buyerNickname: "老板", buyerHeadImage: "https://example.com/avatar.png" });
  });
  it("preserves transfer routing metadata and excludes it from payment reminders", () => {
    const payload = {
      title: "收到一笔转单派单", orderId: "42", orderNo: "DJ42",
      extra: JSON.stringify({ transferNotifyType: "PUBLISHED", transferId: "2140000000000000123" }),
    };
    const message = mapRongMessage({ name: "ORDER_NOTIFY", data: payload }, enums);
    expect(message).toMatchObject({ kind: "orderNotify", transferNotifyType: "PUBLISHED", transferId: "2140000000000000123" });
    expect(parseOrderNotifyPopup(payload)).toBeNull();
  });

  it("keeps buyer handoff messages as text while carrying their order number for refresh", () => {
    const content = "### 订单服务人员变更\n\n您的订单DJ42已成功转给新陪玩接单，祝您游戏愉快～";
    expect(mapRongMessage({ name: "TEXT_NOTIFY_MSG", data: { content } }, enums)).toMatchObject({
      kind: "markdown", text: content, transferOrder: { orderNo: "DJ42" },
    });
  });

  it("reads original large IDs from the serialized RongCloud payload", () => {
    const message = mapRongMessage({
      name: "ORDER_NOTIFY",
      data: '{"transferNotifyType":"PUBLISHED","orderId":2140000000000000123,"transferId":2140000000000000124,"orderNo":"DJ42"}',
    }, enums);
    expect(message).toMatchObject({ kind: "orderNotify", orderId: "2140000000000000123", transferId: "2140000000000000124", orderNo: "DJ42" });
  });

  it("falls back to the order number for unsafe IDs already decoded by the SDK", () => {
    const message = mapRongMessage({
      name: "ORDER_NOTIFY",
      data: { transferNotifyType: "PUBLISHED", orderId: Number.MAX_SAFE_INTEGER + 1, orderNo: "DJ42" },
    }, enums);
    expect(message).toMatchObject({ kind: "orderNotify", orderId: undefined, orderNo: "DJ42" });
  });
  it("maps a persisted RongCloud custom order notification", () => {
    const message = mapRongMessage({
      messageType: 13,
      messageUId: "order-history-1",
      messageIdentifier: "RC:CustomMsg",
      fields: {
        name: "ORDER_NOTIFY",
        data: JSON.stringify({
          title: "订单已接单",
          orderNo: "PZ20261016001",
          payMethodDesc: "盼享卡「双人卡」",
          discountAmountDesc: "2.5钻石",
        }),
      },
      sentTime: 1_792_128_600_000,
      direction: 1,
    }, { image: 4, send: 0 });

    expect(message).toMatchObject({
      id: "order-history-1",
      kind: "orderNotify",
      title: "订单已接单",
      orderNo: "PZ20261016001",
      payMethodDesc: "盼享卡「双人卡」",
      discountAmountDesc: "2.5钻石",
      isMine: false,
    });
  });
});
