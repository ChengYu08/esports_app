import { describe, expect, it } from "vitest";

import { hasAvailableChannelSeat, isPendingMicApproval, micQueueStatusText } from "./channel-mic-queue";
import type { ChannelMicState } from "./api/channel.api";

function buildState(overrides: Partial<ChannelMicState> = {}): ChannelMicState {
  return {
    roomId: "room-1",
    roomVersion: "v1",
    stateVersion: 1,
    micCount: 3,
    micMode: "QUEUE",
    queueLimit: 50,
    seats: [],
    queue: [],
    ...overrides,
  };
}

describe("连麦审批纯逻辑", () => {
  it("仅 APPLY + WAIT_APPROVAL 视为待审批", () => {
    expect(isPendingMicApproval({ userId: "1", entryId: "e1", type: "APPLY", state: "WAIT_APPROVAL" })).toBe(true);
    expect(isPendingMicApproval({ userId: "1", entryId: "e2", type: "FULL_WAIT", state: "WAIT_APPROVAL" })).toBe(false);
    expect(isPendingMicApproval({ userId: "1", entryId: "e3", type: "APPLY", state: "WAIT_CONFIRM" })).toBe(false);
    expect(isPendingMicApproval({ userId: "1", entryId: "e4", state: "WAIT_APPROVAL" })).toBe(false);
  });

  it("非待审批条目按状态输出文案", () => {
    expect(micQueueStatusText({ userId: "1", entryId: "e1", state: "WAIT_CONFIRM" })).toBe("等待本人确认");
    expect(micQueueStatusText({ userId: "1", entryId: "e2", type: "FULL_WAIT", state: "WAIT_SEAT" })).toBe("等待空位");
  });

  it("空位判定排除已占用席位", () => {
    const state = buildState({ seats: [{ seatNo: 1, userId: "9", micId: "m1", muted: false }] });
    expect(hasAvailableChannelSeat(state)).toBe(true);
    expect(hasAvailableChannelSeat(state, 1)).toBe(false);
    expect(hasAvailableChannelSeat(state, 2)).toBe(true);
  });

  it("空位判定排除 WAIT_CONFIRM 预留席位", () => {
    const state = buildState({
      queue: [{ userId: "1", entryId: "e1", type: "APPLY", state: "WAIT_CONFIRM", offerSeatNo: 2, offerId: "o1" }],
    });
    expect(hasAvailableChannelSeat(state)).toBe(true);
    expect(hasAvailableChannelSeat(state, 2)).toBe(false);
    expect(hasAvailableChannelSeat(state, 3)).toBe(true);
  });

  it("无状态快照或麦位全满时判定为无空位", () => {
    expect(hasAvailableChannelSeat(null)).toBe(false);
    const full = buildState({
      micCount: 1,
      seats: [{ seatNo: 1, userId: "9", micId: "m1", muted: false }],
    });
    expect(hasAvailableChannelSeat(full)).toBe(false);
  });
});
