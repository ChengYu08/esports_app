import { describe, expect, it } from "vitest";
import { acceptChannelMicState } from "./channel-seat-state";
import type { ChannelMicState } from "./api/channel.api";

const snapshot: ChannelMicState = { roomId: "1", roomVersion: "2", stateVersion: 5, micCount: 8, micMode: "FREE", queueLimit: 20, seats: [], queue: [] };

describe("频道麦位快照", () => {
  it("忽略其他房间、旧实例和倒序响应", () => {
    expect(acceptChannelMicState(snapshot, { ...snapshot, roomId: "3", stateVersion: 6 }, "1", "2")).toBe(snapshot);
    expect(acceptChannelMicState(snapshot, { ...snapshot, roomVersion: "1", stateVersion: 6 }, "1", "2")).toBe(snapshot);
    expect(acceptChannelMicState(snapshot, { ...snapshot, stateVersion: 4 }, "1", "2")).toBe(snapshot);
  });
  it("接收当前实例更新的快照", () => {
    const next = { ...snapshot, stateVersion: 6 };
    expect(acceptChannelMicState(snapshot, next, "1", "2")).toBe(next);
  });
});
