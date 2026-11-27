import { describe, expect, it } from "vitest";
import { mergeOrderInvites } from "./merge-order-invites";

describe("订单邀请卡片合并", () => {
  it("保留每个邀请最新的卡片以及普通消息的顺序", () => {
    const messages = [
      { id: "a1", inviteId: "a" },
      { id: "text1" },
      { id: "b1", inviteId: "b" },
      { id: "a2", inviteId: "a" },
      { id: "text2" },
      { id: "b2", inviteId: "b" },
      { id: "a3", inviteId: "a" },
    ];
    expect(mergeOrderInvites(messages, (message) => message.inviteId).map((message) => message.id))
      .toEqual(["text1", "text2", "b2", "a3"]);
    expect(messages).toHaveLength(7);
  });
});
