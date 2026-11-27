import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ preflight: vi.fn(), directory: vi.fn(), active: null as null | { roomType: string; roomId: string; clubId: string; channelId: string } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "request" }));
vi.mock("@/features/voice-room/voice-room-session", () => ({ useVoiceRoomSessionStore: { getState: () => ({ activeRoom: mock.active }) } }));
vi.mock("./api/channel.api", () => ({ channelRoomApi: { preflight: mock.preflight }, fetchClubChannelDirectory: mock.directory, getChannelRoomCandidates: (directory: { rooms: { id: string }[] }) => directory.rooms }));

import { checkChannelEntryCapacity } from "./channel-entry-capacity";

describe("频道入场前满员检查", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.active = null;
    mock.directory.mockResolvedValue({ id: "2", enabled: true, rooms: [{ id: "1" }, { id: "2" }], nodes: [{ nodeType: "ROOM", roomId: "1", room: { id: "1" } }, { nodeType: "ROOM", roomId: "2", room: { id: "2" } }] });
  });
  it("目标房间满员时拒绝进入", async () => {
    mock.preflight.mockRejectedValue(new Error("房间人数已满"));
    await expect(checkChannelEntryCapacity("9", "2", "token", "1")).rejects.toThrow("房间人数已满");
  });
  it("默认入口在第一个房间满员时尝试下一个房间", async () => {
    mock.preflight.mockRejectedValueOnce(new Error("房间人数已满")).mockResolvedValueOnce({});
    await expect(checkChannelEntryCapacity("9", "2", "token")).resolves.toBeUndefined();
    expect(mock.preflight).toHaveBeenCalledTimes(2);
  });
  it("恢复当前房间无需预检", async () => {
    mock.active = { roomType: "CHANNEL", roomId: "1", clubId: "9", channelId: "2" };
    await checkChannelEntryCapacity("9", "2", "token", "1");
    expect(mock.preflight).not.toHaveBeenCalled();
  });
  it("密码房仍交给进房流程处理", async () => {
    mock.preflight.mockRejectedValue(new Error("请输入房间密码"));
    await expect(checkChannelEntryCapacity("9", "2", "token", "1")).resolves.toBeUndefined();
  });
});
