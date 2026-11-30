import { describe, expect, it } from "vitest";
import { dedupeQuickMatchRoomShares, parseQuickMatchRoomShare } from "./quick-match-room-share-message";
import { appendCachedVoiceChatMessage, clearVoiceChatMessageCache, getCachedVoiceChatMessages } from "@/features/voice-room/voice-room-message-cache";

const card = { commandName: "QUICK_MATCH_ROOM_SHARE", eventId: "share:QM1:room:1", requestNo: "QM1", status: "EXPIRED", buyerUserId: "9223372036854775806", needVoice: false };
describe("频道分享卡片解析及去重", () => {
  it("实时及历史的 Web 和原生普通消息包装使用相同卡片", () => {
    const web = parseQuickMatchRoomShare({ content: { name: card.commandName, data: JSON.stringify(card) } });
    const native = parseQuickMatchRoomShare({ fields: { msgType: card.commandName, msgFields: JSON.stringify(card) } });
    expect(web).toEqual(native);
    expect(web?.buyerUserId).toBe(card.buyerUserId);
    expect(web?.status).toBe("EXPIRED");
    expect(web?.needVoice).toBe(false);
  });
  it("空值、损坏JSON及错误字段不会进入卡片组件", () => {
    for (const value of [null, undefined, [], "null", { fields: { msgType: card.commandName, msgFields: "null" } }, { fields: "{" }]) {
      expect(parseQuickMatchRoomShare(value)).toBeNull();
    }
    expect(parseQuickMatchRoomShare({ ...card, gameName: {} })?.gameName).toBeUndefined();
  });
  it("解析 Android 融云 SDK 展平后的普通自定义消息及字符串字段", () => {
    expect(parseQuickMatchRoomShare({
      identifier: "QUICK_MATCH_ROOM_SHARE",
      fields: {
        eventId: card.eventId,
        requestNo: card.requestNo,
        needVoice: "false",
        companionPreference: "2",
        realPayAmount: "0",
      },
    })).toEqual({
      eventId: card.eventId,
      requestNo: card.requestNo,
      needVoice: false,
      companionPreference: 2,
      realPayAmount: "0",
    });
  });
  it("价格、计价单位及数量保留原始字段，不依赖后端展示文本", () => {
    const result = parseQuickMatchRoomShare({ ...card, maleUnitPrice: "880.50", femaleUnitPrice: 1680,
      quantity: 2, billingUnitCode: "ROUND", realPayAmount: 0, surchargeAmount: 10 });
    expect(result?.maleUnitPrice).toBe("880.50");
    expect(result?.femaleUnitPrice).toBe(1680);
    expect(result?.quantity).toBe(2);
    expect(result?.billingUnitCode).toBe("ROUND");
    expect(result?.realPayAmount).toBe(0);
    expect(parseQuickMatchRoomShare({ ...card, maleUnitPrice: {}, surchargeAmount: "Infinity" })?.maleUnitPrice).toBeUndefined();
  });
  it("相同业务事件即使融云消息ID不同也只保留一次", () => {
    clearVoiceChatMessageCache("share-test");
    const snapshot = parseQuickMatchRoomShare(card)!;
    appendCachedVoiceChatMessage("share-test", { id: "m1", text: "卡片", sentAt: 1, quickMatchShare: snapshot });
    appendCachedVoiceChatMessage("share-test", { id: "m2", text: "卡片", sentAt: 2, quickMatchShare: snapshot });
    expect(getCachedVoiceChatMessages("share-test")).toHaveLength(1);
    clearVoiceChatMessageCache("share-test");
  });
  it("历史批量合并去重卡片，保留全部普通消息", () => {
    const snapshot = parseQuickMatchRoomShare(card)!;
    const messages = [{ id: "text1" }, { id: "m1", quickMatchShare: snapshot }, { id: "text2" }, { id: "m2", quickMatchShare: snapshot }];
    expect(dedupeQuickMatchRoomShares(messages).map(message => message.id)).toEqual(["text1", "m1", "text2"]);
  });
});
