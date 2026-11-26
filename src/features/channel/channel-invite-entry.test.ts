import { beforeEach, describe, expect, it, vi } from "vitest";
import { leaveActiveRoomForChannelInvite } from "./channel-invite-entry";
import { isChannelMediaExiting, resetChannelMediaExit } from "./channel-media-exit";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { voiceRoomApi } from "@/features/voice-room/voice-room.api";

vi.mock("@esports/auth", () => ({ useAuthStore: { getState: () => ({ accessToken: "auth" }) } }));
vi.mock("@/shared/ui/app-confirm", () => ({ useAppConfirm: { getState: () => ({}) } }));
vi.mock("@/features/voice-room/exit-voice-room", () => ({ exitVoiceRoom: vi.fn() }));
vi.mock("@/features/voice-room/voice-room-rongcloud", () => ({ leaveVoiceChatRoom: vi.fn(async () => {}) }));
vi.mock("@/features/voice-room/voice-room-rtc", () => ({
  leaveVoiceRtc: vi.fn(async () => {}),
  muteVoiceRtc: vi.fn(),
  invalidateVoiceRtcOperations: vi.fn(),
}));
vi.mock("@/features/voice-room/voice-room.api", () => ({ voiceRoomApi: { leave: vi.fn() } }));

const channelRoom = {
  roomId: "1", roomVersion: "1", roomType: "CHANNEL" as const,
  rongChatroomId: "pz_1_1", roomName: "频道房", creatorUserId: "1", ownerName: "房主",
};

beforeEach(() => {
  vi.clearAllMocks();
  resetChannelMediaExit();
  vi.mocked(voiceRoomApi.leave).mockResolvedValue(undefined);
});

describe("频道邀请切房", () => {
  it("旧实例的退房请求完成后不清除同房间的新实例", async () => {
    const newRoom = { ...channelRoom, roomVersion: "2", rongChatroomId: "pz_1_2" };
    let finish!: () => void;
    vi.mocked(voiceRoomApi.leave).mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(undefined); }));
    useVoiceRoomSessionStore.setState({ activeRoom: channelRoom, joiningRoom: null });
    const pending = leaveActiveRoomForChannelInvite("2");
    useVoiceRoomSessionStore.setState({ activeRoom: newRoom });
    finish();
    expect(await pending).toBe(false);
    expect(useVoiceRoomSessionStore.getState().activeRoom).toBe(newRoom);
  });

  it("退房期间会话对象被多端同步整体替换时，同房间实例仍正常清理并放行", async () => {
    const resynced = { ...channelRoom };
    let finish!: () => void;
    vi.mocked(voiceRoomApi.leave).mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(undefined); }));
    useVoiceRoomSessionStore.setState({ activeRoom: channelRoom, joiningRoom: null });
    const pending = leaveActiveRoomForChannelInvite("2");
    useVoiceRoomSessionStore.setState({ activeRoom: resynced });
    finish();
    expect(await pending).toBe(true);
    expect(useVoiceRoomSessionStore.getState().activeRoom).toBeNull();
  });

  it("切房一开始就置位退出意图，让在途的恢复任务失效", async () => {
    useVoiceRoomSessionStore.setState({ activeRoom: channelRoom, joiningRoom: null });
    let finish!: () => void;
    vi.mocked(voiceRoomApi.leave).mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(undefined); }));
    const pending = leaveActiveRoomForChannelInvite("2");
    // 退房请求尚未返回时退出意图已经生效
    expect(isChannelMediaExiting()).toBe(true);
    finish();
    expect(await pending).toBe(true);
  });

  it("会话在退房期间已被清理时不清除别人的会话，仍放行进入", async () => {
    useVoiceRoomSessionStore.setState({ activeRoom: channelRoom, joiningRoom: null });
    const pending = leaveActiveRoomForChannelInvite("2");
    useVoiceRoomSessionStore.setState({ activeRoom: null, joiningRoom: null });
    expect(await pending).toBe(true);
    expect(useVoiceRoomSessionStore.getState().activeRoom).toBeNull();
  });
});
