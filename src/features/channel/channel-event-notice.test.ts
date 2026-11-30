import { describe, expect, it, vi } from "vitest";

import type { RongCommand } from "@/features/message/rongcloud-command";

import { buildChannelEventNotice } from "./channel-event-notice";

vi.mock("@/core/logging/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));

// 服务端 fastjson 序列化 LocalDateTime 的北京时区墙钟时间：过期时间固定为 2026-01-01 00:00:30（+8）
const FUTURE_EXPIRE_TIME = "2026-01-01 00:00:30";
const NOW = Date.UTC(2025, 11, 31, 16, 0, 0); // 北京时间 2026-01-01 00:00:00

function channelEvent(overrides: Record<string, unknown> = {}): RongCommand {
  const { senderId, name, ...dataOverrides } = overrides;
  return {
    senderId: typeof senderId === "string" ? senderId : "50000000",
    name: typeof name === "string" ? name : "CHANNEL_EVENT",
    data: {
      eventId: "evt-1",
      expireTime: FUTURE_EXPIRE_TIME,
      type: "SYSTEM_MESSAGE",
      roomId: "88",
      roomVersion: 3,
      message: "1001 已上麦",
      ...dataOverrides,
    },
  };
}

const nicknameOf = (userId: string) => (userId === "1001" ? "小明" : undefined);

describe("buildChannelEventNotice", () => {
  it("上麦提示替换前缀用户 ID 为成员昵称，生成 kind=system 消息", () => {
    expect(buildChannelEventNotice({ command: channelEvent(), roomId: "88", roomVersion: "3", nicknameOf, now: NOW })).toEqual({
      id: "channel-event:evt-1",
      nickname: "系统",
      kind: "system",
      text: "小明 已上麦",
      sentAt: NOW,
    });
  });

  it("被房管请下麦同样替换昵称；查不到昵称保留原 ID", () => {
    const kick = channelEvent({ message: "1001 被房管请下麦" });
    expect(buildChannelEventNotice({ command: kick, roomId: "88", roomVersion: "3", nicknameOf, now: NOW })?.text).toBe("小明 被房管请下麦");
    const unknown = channelEvent({ message: "2002 已下麦" });
    expect(buildChannelEventNotice({ command: unknown, roomId: "88", roomVersion: "3", nicknameOf, now: NOW })?.text).toBe("2002 已下麦");
  });

  it("排队私有提醒无 ID 前缀，原样展示", () => {
    const command = channelEvent({ type: "PRIVATE_MESSAGE", message: "你的连麦申请已被拒绝" });
    expect(buildChannelEventNotice({ command, roomId: "88", roomVersion: "3", nicknameOf, now: NOW })?.text).toBe("你的连麦申请已被拒绝");
  });

  it.each([
    ["非平台通知号发送", channelEvent({ senderId: "1001" })],
    ["缺少 eventId", channelEvent({ eventId: "" })],
    ["expireTime 已过期", channelEvent({ expireTime: "2025-01-01 00:00:00" })],
    ["expireTime 不可解析", channelEvent({ expireTime: "not-a-date" })],
    ["房间不匹配", channelEvent({ roomId: "99" })],
    ["房间实例版本不匹配", channelEvent({ roomVersion: 4 })],
    ["事件类型不在提示范围", channelEvent({ type: "DIRECTORY_CHANGED" })],
    ["正文缺失", channelEvent({ message: "" })],
  ])("校验不通过返回 null：%s", (_name, command) => {
    expect(buildChannelEventNotice({ command, roomId: "88", roomVersion: "3", nicknameOf, now: NOW })).toBeNull();
  });

  it("其他命令不处理", () => {
    const command = channelEvent({ name: "CHANNEL_MIC_DOWN" });
    expect(buildChannelEventNotice({ command, roomId: "88", roomVersion: "3", nicknameOf, now: NOW })).toBeNull();
  });
});
