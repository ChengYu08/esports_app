import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ directory: vi.fn(), stats: vi.fn() }));
vi.mock("@/features/channel/api/channel.api", () => ({
  fetchClubChannelDirectory: mocks.directory,
  channelRoomApi: { stats: mocks.stats },
  getChannelRoomCandidates: (directory: { rooms: unknown[] }) => directory.rooms,
}));
import { loadNoGrabLobbyRooms } from "./no-grab-lobby-rooms";
beforeEach(() => {
  mocks.directory.mockResolvedValue({ id: "channel", channelName: "大厅", enabled: true,
    rooms: [{ id: "public", accessType: "PUBLIC" }, { id: "password", accessType: "PASSWORD" }, { id: "empty", accessType: "PUBLIC" }] });
  mocks.stats.mockResolvedValue({ rooms: [{ roomId: "public", onlineCount: 2 }, { roomId: "password", onlineCount: 10 }, { roomId: "empty", onlineCount: 0 }] });
});
describe("引导前房间筛选", () => {
  it("仅保留有人且无密码的房间", async () => {
    const result = await loadNoGrabLobbyRooms("club");
    expect(result?.rooms.map(item => item.room.id)).toEqual(["public"]);
  });
  it("全部为空或有密码时返回空候选，宿主不打开弹窗", async () => {
    mocks.stats.mockResolvedValue({ rooms: [{ roomId: "password", onlineCount: 10 }] });
    expect((await loadNoGrabLobbyRooms("club"))?.rooms).toEqual([]);
  });
  it("关闭的频道没有候选", async () => {
    mocks.directory.mockResolvedValue({ enabled: false });
    expect(await loadNoGrabLobbyRooms("club")).toBeNull();
  });
});
