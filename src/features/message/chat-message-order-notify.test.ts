import { describe, expect, it } from "vitest";

import { mapRongMessage, messagePreview, type RongSdkMessage } from "./chat-message";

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

  it("ignores non-text notification content", () => {
    expect(mapRongMessage({
      identifier: "TEXT_NOTIFY_MSG",
      fields: { content: { invalid: true } },
    }, enums)).toBeNull();
  });
});

describe("order assistant history messages", () => {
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
