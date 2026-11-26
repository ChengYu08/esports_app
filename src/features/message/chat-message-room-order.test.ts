import { describe, expect, it } from "vitest";
import { mapRongMessage, messagePreview } from "./chat-message";

describe("代客下单邀请消息", () => {
  it("识别私聊自定义邀请并生成会话摘要", () => {
    const result = mapRongMessage({ messageUId: "m1", messageIdentifier: "RC:CustomMsg", fields: { name: "ROOM_ORDER_INVITE", data: JSON.stringify({ inviteId: "123" }) } }, { image: 4, send: 0 });
    expect(result).toMatchObject({ kind: "roomOrderInvite", inviteId: "123" });
    expect(result && messagePreview(result)).toBe("[代客下单邀请]");
  });

  it("忽略无效邀请编号", () => {
    expect(mapRongMessage({ messageUId: "m2", messageIdentifier: "RC:CustomMsg", fields: { name: "ROOM_ORDER_INVITE", data: JSON.stringify({ inviteId: "bad" }) } }, { image: 4, send: 0 })).toBeNull();
  });
});
