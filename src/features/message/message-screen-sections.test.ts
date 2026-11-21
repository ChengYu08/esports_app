import { describe, expect, it } from "vitest";

import type { MessageListItemModel } from "./message.types";
import { partitionMessageScreenItems } from "./message-screen-sections";

function item(id: string, title: string): MessageListItemModel {
  return {
    id,
    kind: "conversation",
    title,
    preview: "消息摘要",
    time: "10:00",
    avatar: 1,
  };
}

describe("partitionMessageScreenItems", () => {
  it("固定平台与订单入口，并保留其他会话的原顺序", () => {
    const companion = item("user-1", "陪玩师");
    const platform = item("rc_p_50000000", "平台通知");
    const dispatch = item("rc_p_50000001", "派单助手");
    const order = item("50000002", "订单助手");

    expect(
      partitionMessageScreenItems([companion, platform, dispatch, order]),
    ).toEqual({
      platform,
      order,
      conversations: [companion, dispatch],
    });
  });
});
