import { describe, expect, it, vi } from "vitest";

import { buildChannelMemberChangeNotice, formatChannelMessageText } from "./channel-member-notice";

vi.mock("@/core/logging/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));

const NOW = Date.UTC(2025, 11, 31, 16, 0, 0); // 北京时间 2026-01-01 00:00:00

describe("buildChannelMemberChangeNotice", () => {
  it("进出通知显示本地时分秒，普通消息保持原样", () => {
    const sentAt = new Date(2026, 0, 1, 17, 0, 12).getTime();
    expect(formatChannelMessageText({ id: "member-change:1", kind: "system", text: "进入了房间", sentAt })).toBe("进入了房间 17:00:12");
    expect(formatChannelMessageText({ id: "member-change:2", kind: "system", text: "离开了房间", sentAt })).toBe("离开了房间 17:00:12");
    expect(formatChannelMessageText({ id: "chat:1", kind: "chat", text: "你好", sentAt })).toBe("你好");
  });
  it("反复进出时将成员头像保存到每条通知", () => {
    const base = { roomId: "avatar", roomVersion: "1", selfId: "1000", members: [{ userId: "1001", nickname: "小明", headImage: "avatar.png" }], now: NOW };
    for (const actionType of [1, 2, 1, 2, 1]) {
      const { tips } = buildChannelMemberChangeNotice({ ...base, actions: [{ userId: "1001", actionType }] });
      expect(tips[0].avatar).toBe("avatar.png");
    }
  });
  it("join/leave 各生成一条 system 提示，昵称取成员表，userId 数字串化", () => {
    const { tips, placeholderTips } = buildChannelMemberChangeNotice({
      roomId: "88",
      roomVersion: "3",
      selfId: "1000",
      members: [{ userId: "1001", nickname: "小明" }],
      actions: [
        { userId: 1001, actionType: 1 },
        { userId: "1001", actionType: 2 },
      ],
      now: NOW,
    });
    expect(tips).toEqual([
      { id: `member-change:88:3:1001:join:${NOW}`, userId: "1001", nickname: "小明", kind: "system", text: "进入了房间", sentAt: NOW },
      { id: `member-change:88:3:1001:leave:${NOW}`, userId: "1001", nickname: "小明", kind: "system", text: "离开了房间", sentAt: NOW },
    ]);
    expect(placeholderTips).toEqual([]);
  });

  it("自己的进出不提示", () => {
    const { tips } = buildChannelMemberChangeNotice({
      roomId: "88",
      roomVersion: "3",
      selfId: "1000",
      members: [],
      actions: [
        { userId: "1000", actionType: 1 },
        { userId: "1000", actionType: 2 },
      ],
      now: NOW,
    });
    expect(tips).toEqual([]);
  });

  it("未知动作类型（UNKNOWN=0/缺省/越界值）不提示", () => {
    const { tips } = buildChannelMemberChangeNotice({
      roomId: "88",
      roomVersion: "3",
      selfId: "1000",
      members: [],
      actions: [{ userId: "1001", actionType: 0 }, { userId: "1001" }, { userId: "1001", actionType: 3 }],
      now: NOW,
    });
    expect(tips).toEqual([]);
  });

  it("同一房间实例内同一用户同一动作去重；join→leave 动作翻转时各自提示", () => {
    const base = { roomId: "88", roomVersion: "9", selfId: "1000", members: [], now: NOW };
    const first = buildChannelMemberChangeNotice({ ...base, actions: [{ userId: "1001", actionType: 1 }] });
    expect(first.tips).toHaveLength(1);
    const again = buildChannelMemberChangeNotice({ ...base, actions: [{ userId: "1001", actionType: 1 }] });
    expect(again.tips).toEqual([]);
    const leave = buildChannelMemberChangeNotice({ ...base, actions: [{ userId: "1001", actionType: 2 }] });
    expect(leave.tips).toHaveLength(1);
  });

  it("昵称取不到用「用户{id}」占位并归入 placeholderTips", () => {
    const { tips, placeholderTips } = buildChannelMemberChangeNotice({
      roomId: "88",
      roomVersion: "4",
      selfId: "1000",
      members: [{ userId: "1001" }],
      actions: [
        { userId: "1001", actionType: 1 },
        { userId: "1002", actionType: 1 },
      ],
      now: NOW,
    });
    expect(tips.map((tip) => tip.nickname)).toEqual(["用户1001", "用户1002"]);
    expect(placeholderTips).toEqual([
      { messageId: tips[0].id, userId: "1001" },
      { messageId: tips[1].id, userId: "1002" },
    ]);
  });
});
