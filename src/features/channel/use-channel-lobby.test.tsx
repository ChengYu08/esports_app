import React from "react";
import { act, create } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChannelMicSwitchResult } from "./use-channel-lobby";

vi.mock("./channel-join-sound", () => ({ CHANNEL_JOIN_SOUND_REPEAT_GAP_MS: 3000, CHANNEL_MEMBER_ACTION_JOIN: 1, CHANNEL_MEMBER_ACTION_LEAVE: 2, playChannelJoinSound: vi.fn() }));

type Seat = { seatNo: number; userId: string; micId: string; muted: boolean };
type RtcRole = 1 | 2;

/** 假环境：可变的麦位、连接与准入状态，各 mock 读取这里的最新值 */
const mocks = vi.hoisted(() => {
  const roomData = { id: "10", roomVersion: "1", roomName: "频道房", roomType: "CHANNEL", channelId: "c1", clubId: "club1", rongChatroomId: "pz_10_1", rtcChannelName: "pz_10_1", creatorUserId: "9", micMode: "FREE", micCount: 8 };
  const directory = {
    id: "c1", clubId: "club1", enabled: true,
    nodes: [
      { id: "g1", nodeType: "GROUP", nodeName: "分组", sort: 0, parentId: null, roomId: null, room: null },
      { id: "r1", nodeType: "ROOM", nodeName: "房间", sort: 0, parentId: "g1", roomId: "10", room: roomData },
    ],
  };
  const state = {
    roomData,
    memberListeners: new Set<(id: string, actions: { userId?: string; actionType?: number }[]) => void>(),
    directory,
    auth: { accessToken: "token", user: { id: "5", nickname: "我" } },
    rtcCallbacks: null as null | Record<string, (...args: never[]) => void>,
    rtcConnected: false,
    rtcRole: 2 as RtcRole,
    publishState: null as number | null,
    /** getRtcToken 的定制返回；为 null 时按当前席位推导角色 */
    accessOverride: null as null | Record<string, unknown>,
    applyRoleResult: true,
    seats: [] as Seat[],
    micVersion: 0,
    accessCount: 0,
    /** 声网连接快照的默认实现 */
    snapshot: (): { channelName: string; uid: number; live: boolean; role: RtcRole; publishState: number | null; connection: "connected" | "connecting" | "failed"; connected: boolean } => ({
      channelName: "pz_10_1",
      uid: 5,
      live: true,
      role: state.rtcRole,
      publishState: state.publishState,
      connection: state.rtcConnected ? "connected" : "failed",
      connected: state.rtcConnected,
    }),
    micState: () => ({ roomId: "10", roomVersion: "1", stateVersion: state.micVersion, micCount: 8, micMode: "FREE" as const, queueLimit: 20, seats: state.seats.map((seat) => ({ ...seat })), queue: [] }),
  };
  return state;
});

vi.mock("@esports/auth", () => ({ useAuthStore: Object.assign((select: (value: unknown) => unknown) => select(mocks.auth), { getState: () => mocks.auth }) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "request-id" }));
vi.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock("@/core/logging/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/core/network/api-client", () => ({ ApiError: class ApiError extends Error {} }));
vi.mock("@/features/auth/user-profile-store", () => ({ useUserProfileStore: { getState: () => ({ hydrateProfiles: vi.fn(async () => []), byId: {} }) } }));
vi.mock("@/features/message/chat-image-upload", () => ({ uploadChatImage: vi.fn() }));
vi.mock("@/features/message/rongcloud-im", () => ({
  initializeRongCloud: vi.fn(async () => true),
  subscribeRongChatRoomEntries: vi.fn(() => () => undefined),
  subscribeRongMessageEvents: vi.fn(() => () => undefined),
  subscribeRongCommands: vi.fn(() => () => undefined),
}));
vi.mock("@/features/voice-room/voice-room.api", () => ({
  resolveVoiceRoomId: () => null,
  voiceRoomApi: {
    getJoinedRoom: vi.fn(async () => null),
    leaveSession: vi.fn(async () => undefined),
    prepareJoin: vi.fn(async () => mocks.roomData),
    getRtcToken: vi.fn(async () => {
      mocks.accessCount += 1;
      if (mocks.accessOverride) {
        return mocks.accessOverride;
      }
      // 与服务端一致：在麦签发主播凭证，不在麦签发观众凭证
      const onMic = mocks.seats.some((seat) => seat.userId === "5");
      return { accessStatus: "READY", token: `token-${mocks.accessCount}`, channelName: "pz_10_1", uid: 5, appId: "app", role: onMic ? "BROADCASTER" : "AUDIENCE" };
    }),
    getRoomMembers: vi.fn(async () => ({ roomVersion: "1", members: [] })),
    leave: vi.fn(async () => undefined),
  },
}));
vi.mock("@/features/voice-room/voice-room-device", () => ({
  confirmVoiceDevice: vi.fn(async () => undefined),
  checkVoiceDeviceRelease: vi.fn(async () => undefined),
  checkVoiceOccupancy: vi.fn(),
  ensureVoiceDevice: vi.fn(),
}));
vi.mock("@/features/voice-room/exit-voice-room", () => ({ exitOccupiedVoiceRoom: vi.fn(async () => undefined) }));
vi.mock("@/features/voice-room/voice-room-message-cache", () => ({
  getCachedVoiceChatMessages: vi.fn(() => []),
  setCachedVoiceChatMessages: vi.fn(),
  subscribeCachedVoiceChatAppends: vi.fn(() => () => {}),
}));
vi.mock("@/features/voice-room/voice-room-rongcloud", () => ({
  getVoiceChatHistoryPage: vi.fn(),
  joinVoiceChatRoom: vi.fn(async () => undefined),
  leaveVoiceChatRoom: vi.fn(async () => undefined),
  sendVoiceChatImage: vi.fn(),
  sendVoiceChatMessage: vi.fn(),
  subscribeVoiceChatMessages: vi.fn(() => () => undefined),
  subscribeVoiceChatMembers: vi.fn((listener: (id: string, actions: { userId?: string; actionType?: number }[]) => void) => {
    mocks.memberListeners.add(listener);
    return () => { mocks.memberListeners.delete(listener); };
  }),
}));
vi.mock("@/features/voice-room/voice-room-rtc", () => ({
  getVoiceRtcSnapshot: vi.fn(() => mocks.snapshot()),
  isVoiceRtcPublishing: vi.fn(() => mocks.publishState === 3),
  joinVoiceRtc: vi.fn(async (options: { role?: string; callbacks?: Record<string, (...args: never[]) => void> }) => {
    mocks.rtcCallbacks = options.callbacks ?? null;
    mocks.rtcRole = options.role === "BROADCASTER" ? 1 : 2;
    mocks.rtcConnected = true;
    return true;
  }),
  applyVoiceRtcRole: vi.fn(async (_channel: string, _token: string, role: string) => {
    if (!mocks.rtcConnected || !mocks.applyRoleResult) {
      return false;
    }
    mocks.rtcRole = role === "BROADCASTER" ? 1 : 2;
    return true;
  }),
  leaveVoiceRtc: vi.fn(async () => {
    mocks.rtcConnected = false;
  }),
  muteVoiceRtc: vi.fn((muted: boolean) => {
    if (!muted) {
      // 与 SDK 一致：请求发布后状态先离开「已发布」，等 SDK 上报
      mocks.publishState = 1;
    }
    return 0;
  }),
  invalidateVoiceRtcOperations: vi.fn(),
}));
vi.mock("@/shared/ui/app-confirm", () => {
  const confirm = vi.fn(async () => true);
  return { useAppConfirm: { getState: () => ({ confirm }) } };
});
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("./channel-member-roles", () => ({ fetchChannelMemberRoles: vi.fn(async () => ({})) }));
vi.mock("./channel-invite-entry", () => ({ leaveActiveRoomForChannelInvite: vi.fn(async () => true) }));
vi.mock("./api/channel.api", async () => {
  const actual = await vi.importActual<typeof import("./api/channel.api")>("./api/channel.api");
  return {
    getChannelRoomCandidates: actual.getChannelRoomCandidates,
    fetchClubChannelDirectory: vi.fn(),
    channelRoomApi: {
      preflight: vi.fn(async () => mocks.roomData),
      join: vi.fn(async () => mocks.roomData),
      micState: vi.fn(async () => mocks.micState()),
      members: vi.fn(async () => []),
      operateMic: vi.fn(async (_roomId: string, _version: string, _token: string, action: { micId?: string; muted?: boolean }) => {
        mocks.seats = mocks.seats.map((seat) => (seat.micId === action.micId ? { ...seat, muted: Boolean(action.muted) } : seat));
        mocks.micVersion += 1;
        return mocks.micState();
      }),
      stats: vi.fn(async () => ({ rooms: [] })),
      permissions: vi.fn(async () => ({ canManageRoom: false, canMoveMembers: false, canApproveMic: false })),
      orderInvites: vi.fn(async () => []),
      orderInvite: vi.fn(),
    },
  };
});

const { useChannelLobby } = await import("./use-channel-lobby");
const { useVoiceRoomSessionStore } = await import("@/features/voice-room/voice-room-session");
const { voiceRoomApi } = await import("@/features/voice-room/voice-room.api");
const rtc = await import("@/features/voice-room/voice-room-rtc");
const { confirmVoiceDevice } = await import("@/features/voice-room/voice-room-device");
const { checkVoiceOccupancy } = await import("@/features/voice-room/voice-room-device");
const { ensureVoiceDevice } = await import("@/features/voice-room/voice-room-device");
const { exitOccupiedVoiceRoom } = await import("@/features/voice-room/exit-voice-room");
const { markChannelReceptionEntry, clearChannelReceptionEntry } = await import("./channel-reception-entry");
const { channelRoomApi } = await import("./api/channel.api");
const { leaveVoiceChatRoom } = await import("@/features/voice-room/voice-room-rongcloud");
const { fetchClubChannelDirectory } = await import("./api/channel.api");
const { useAppConfirm } = await import("@/shared/ui/app-confirm");
const { getVoiceChatHistoryPage } = await import("@/features/voice-room/voice-room-rongcloud");
vi.mocked(fetchClubChannelDirectory).mockResolvedValue(mocks.directory as never);

type Lobby = ReturnType<typeof useChannelLobby>;
let latest!: Lobby;
let renderer!: ReturnType<typeof create>;

/** 让调度器的多步 await 全部推进完 */
async function flush() {
  for (let index = 0; index < 80; index += 1) {
    await Promise.resolve();
  }
}

/** 进入频道房，并等首次接入与初始核对完成 */
async function enterLobby(expectedRoomId: string | null = "10", targetRoomId?: string) {
  const queryClient = new QueryClient();
  function Component() {
    latest = useChannelLobby("club1", "c1", targetRoomId);
    return null;
  }
  await act(async () => {
    renderer = create(<QueryClientProvider client={queryClient}><Component /></QueryClientProvider>);
    await flush();
  });
  expect(latest.room?.id ?? null).toBe(expectedRoomId);
  expect(useVoiceRoomSessionStore.getState().activeRoom?.roomId ?? null).toBe(expectedRoomId);
}

/** 服务端麦位快照变化并刷新到界面 */
async function updateSeats(seats: Seat[]) {
  mocks.seats = seats;
  mocks.micVersion += 1;
  await act(async () => {
    await latest.refreshMic();
    await flush();
  });
}

/** 推进时间（巡检与退避定时器）并等由此触发的恢复流程结束 */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await flush();
  });
}

/** SDK 上报本地音频发布状态 */
async function reportPublish(state: number) {
  mocks.publishState = state;
  await act(async () => {
    (mocks.rtcCallbacks?.onAudioPublishStateChanged as ((newState: number) => void) | undefined)?.(state);
    await flush();
  });
}

/** 触发一次声网回调并等恢复流程结束 */
async function emit(event: "onTokenWillExpire" | "onTokenExpired" | "onConnectionStateChanged", arg?: string) {
  await act(async () => {
    if (arg === undefined) {
      mocks.rtcCallbacks?.[event]?.();
    } else {
      (mocks.rtcCallbacks?.[event] as ((value: string) => void) | undefined)?.(arg);
    }
    await flush();
  });
}

/** 发起开麦但不等待结果（结果依赖 SDK 上报或定时器）；用对象包一层，避免被 async 函数自动解包 */
async function startOpenMic(): Promise<{ opening: Promise<ChannelMicSwitchResult> }> {
  let opening!: Promise<ChannelMicSwitchResult>;
  await act(async () => {
    opening = latest.setMicOpen(true);
    await flush();
  });
  return { opening };
}

const muteCalls = () => vi.mocked(rtc.muteVoiceRtc).mock.calls.map(([muted]) => muted);
const lastMute = () => muteCalls().at(-1);
const joinCalls = () => vi.mocked(rtc.joinVoiceRtc).mock.calls;
const lastAppliedRole = () => vi.mocked(rtc.applyVoiceRtcRole).mock.calls.at(-1)?.[2];

describe("频道大厅语音协调", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.memberListeners.clear();
    vi.useFakeTimers();
    mocks.rtcConnected = false;
    mocks.rtcRole = 2;
    mocks.publishState = null;
    mocks.accessOverride = null;
    mocks.applyRoleResult = true;
    mocks.seats = [];
    mocks.micVersion = 0;
    mocks.accessCount = 0;
    // clearAllMocks 不重置实现：恢复被单个用例改写的默认实现
    vi.mocked(rtc.getVoiceRtcSnapshot).mockReset().mockImplementation(mocks.snapshot);
    vi.mocked(voiceRoomApi.leave).mockReset().mockResolvedValue(undefined);
    vi.mocked(voiceRoomApi.getRoomMembers).mockReset().mockResolvedValue({ roomVersion: "1", members: [] });
    vi.mocked(channelRoomApi.members).mockReset().mockResolvedValue([]);
    vi.mocked(checkVoiceOccupancy).mockReset().mockResolvedValue({ currentSession: false, releaseRequired: false, switchAllowed: false });
    vi.mocked(useAppConfirm.getState().confirm).mockReset().mockResolvedValue(true);
    vi.mocked(getVoiceChatHistoryPage).mockReset().mockResolvedValue({ messages: [], nextTimestamp: null });
    useVoiceRoomSessionStore.setState({ activeRoom: null, joiningRoom: null, lastKickedRoom: null });
    clearChannelReceptionEntry("10", "club1", "5");
  });

  it("接待通知从其他设备的个人房切入时，预检后退出旧房再进频道", async () => {
    vi.mocked(checkVoiceOccupancy).mockResolvedValue({
      room: { id: "20", roomVersion: "3", roomType: "PERSONAL", creatorUserId: "9", rongChatroomId: "old" },
      currentSession: false, releaseRequired: false, switchAllowed: true,
    } as never);
    markChannelReceptionEntry("10", "club1", "5", Date.now() + 60_000);
    const queryClient = new QueryClient();
    function Component() {
      latest = useChannelLobby("club1", "c1", "10");
      return null;
    }
    await act(async () => {
      renderer = create(<QueryClientProvider client={queryClient}><Component /></QueryClientProvider>);
      await flush();
    });
    expect(exitOccupiedVoiceRoom).toHaveBeenCalledWith(expect.objectContaining({ roomId: "20", roomVersion: "3" }), "5", "token");
    expect(vi.mocked(channelRoomApi.preflight).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(exitOccupiedVoiceRoom).mock.invocationCallOrder[0]);
    expect(vi.mocked(exitOccupiedVoiceRoom).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(channelRoomApi.join).mock.invocationCallOrder[0]);
    expect(latest.room?.id).toBe("10");
  });

  it("合并在房成员头像框并在失败时保留，明确卸下后清除", async () => {
    const frame = { propId: "3", coverUrl: "cover.png", animationUrl: "frame.svga", animationType: "SVGA" };
    vi.mocked(voiceRoomApi.getRoomMembers).mockResolvedValue({ roomVersion: "1", members: [{ userId: "7", nickname: "成员", avatar: "avatar.png" }] });
    vi.mocked(channelRoomApi.members).mockResolvedValue([{ userId: "7", appearance: { avatarFrame: frame } }]);
    await enterLobby();
    expect(latest.members.find((member) => member.userId === "7")?.avatarFrame).toEqual(frame);
    vi.mocked(channelRoomApi.members).mockRejectedValueOnce(new Error("暂时不可用"));
    await act(async () => { await latest.refreshRoom(); await flush(); });
    expect(latest.members.find((member) => member.userId === "7")?.avatarFrame).toEqual(frame);
    vi.mocked(channelRoomApi.members).mockResolvedValue([{ userId: "7", appearance: { avatarFrame: null } }]);
    await act(async () => { await latest.refreshRoom(); await flush(); });
    expect(latest.members.find((member) => member.userId === "7")?.avatarFrame).toBeNull();
  });

  it("同一个频道房先确认设备接续，再恢复现有准入", async () => {
    const occupied = { ...mocks.roomData, roomType: "CHANNEL" as const };
    vi.mocked(checkVoiceOccupancy).mockResolvedValueOnce({ room: occupied, currentSession: false, releaseRequired: false, switchAllowed: true });
    vi.mocked(ensureVoiceDevice).mockResolvedValueOnce(occupied);
    await enterLobby("10", "10");
    expect(ensureVoiceDevice).toHaveBeenCalledWith("token", occupied, { allowChannel: true, isCurrent: expect.any(Function) });
    expect(channelRoomApi.preflight).toHaveBeenCalledBefore(vi.mocked(ensureVoiceDevice));
    expect(ensureVoiceDevice).toHaveBeenCalledBefore(vi.mocked(voiceRoomApi.prepareJoin));
    expect(voiceRoomApi.leaveSession).not.toHaveBeenCalled();
    expect(channelRoomApi.join).not.toHaveBeenCalled();
  });

  it.each(["确认", "取消", "目标满员"])("另一端在 A 房，本端进 B 房时处理%s", async (mode) => {
    const original = { ...mocks.roomData, id: "9", roomName: "原频道房", roomType: "CHANNEL" as const };
    const confirm = vi.mocked(useAppConfirm.getState().confirm);
    vi.mocked(checkVoiceOccupancy).mockResolvedValueOnce({ room: original, currentSession: false, releaseRequired: false, switchAllowed: true });
    confirm.mockResolvedValueOnce(mode === "确认");
    if (mode === "目标满员") {
      vi.mocked(channelRoomApi.preflight).mockRejectedValueOnce(new Error("房间人数已满"));
    }
    await enterLobby(mode === "确认" ? "10" : null, "10");
    expect(ensureVoiceDevice).not.toHaveBeenCalled();
    if (mode === "目标满员") {
      expect(confirm).not.toHaveBeenCalled();
    } else {
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("原频道房") }));
      expect(channelRoomApi.preflight).toHaveBeenCalledBefore(confirm);
    }
    if (mode === "确认") {
      expect(voiceRoomApi.leaveSession).toHaveBeenCalledWith("9", "1", "token");
      expect(confirm).toHaveBeenCalledBefore(vi.mocked(voiceRoomApi.leaveSession));
      expect(voiceRoomApi.leaveSession).toHaveBeenCalledBefore(vi.mocked(channelRoomApi.join));
    } else {
      expect(voiceRoomApi.leaveSession).not.toHaveBeenCalled();
      expect(channelRoomApi.join).not.toHaveBeenCalled();
    }
  });

  it("目标房正式准入失败时说明原设备已经退出", async () => {
    const original = { ...mocks.roomData, id: "9", roomName: "原频道房", roomType: "CHANNEL" as const };
    vi.mocked(checkVoiceOccupancy).mockResolvedValueOnce({ room: original, currentSession: false, releaseRequired: false, switchAllowed: true });
    vi.mocked(channelRoomApi.join).mockRejectedValueOnce(new Error("房间人数已满"));
    await enterLobby(null, "10");
    expect(voiceRoomApi.leaveSession).toHaveBeenCalledBefore(vi.mocked(channelRoomApi.join));
    expect(latest.error).toBe("原设备已退出「原频道房」，房间人数已满");
  });
  afterEach(async () => {
    await act(async () => {
      renderer.unmount();
    });
    useVoiceRoomSessionStore.setState({ activeRoom: null, joiningRoom: null, lastKickedRoom: null });
    vi.useRealTimers();
  });

  it("频道进房不拉取云端历史消息", async () => {
    const newest = { id: "new", text: "新消息", sentAt: 20 };
    vi.mocked(getVoiceChatHistoryPage)
      .mockResolvedValueOnce({ messages: [newest], nextTimestamp: 20 });
    await enterLobby();
    expect(getVoiceChatHistoryPage).not.toHaveBeenCalled();
    expect(latest.messages).toEqual([]);
  });

  it("退房后忽略迟到的公屏历史", async () => {
    type Page = Awaited<ReturnType<typeof getVoiceChatHistoryPage>>;
    let finish!: (page: Page) => void;
    vi.mocked(getVoiceChatHistoryPage).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await enterLobby();
    await act(async () => { await latest.leave(); });
    expect(getVoiceChatHistoryPage).not.toHaveBeenCalled();
    await act(async () => {
      finish({ messages: [{ id: "stale", text: "旧房消息", sentAt: 20 }], nextTimestamp: null });
    });
    expect(latest.messages.some((message) => message.id === "stale")).toBe(false);
  });

  it("进房使用直播场景并按服务端资格接入；初始核对只换凭证不重入，稳定后巡检不产生请求", async () => {
    await enterLobby();
    expect(joinCalls()).toHaveLength(1);
    expect(joinCalls()[0][0]).toMatchObject({ live: true, role: "AUDIENCE", channelName: "pz_10_1" });
    expect(lastAppliedRole()).toBe("AUDIENCE");
    expect(confirmVoiceDevice).toHaveBeenCalled();
    const accessCount = mocks.accessCount;
    await advance(95_000);
    expect(mocks.accessCount).toBe(accessCount);
    expect(joinCalls()).toHaveLength(1);
  });

  it("上麦换成主播凭证并升为主播；席位默认闭麦时不发送", async () => {
    await enterLobby();
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: true }]);
    expect(lastAppliedRole()).toBe("BROADCASTER");
    expect(lastMute()).toBe(true);
    expect(muteCalls()).not.toContain(false);
  });

  it("在麦开麦：席位同步后才打开发送，SDK 确认发布后才返回生效", async () => {
    await enterLobby();
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: true }]);
    const { opening } = await startOpenMic();
    // 席位已同步为开麦，SDK 侧已请求打开发送，但 SDK 确认前仍不返回成功
    expect(mocks.seats[0].muted).toBe(false);
    expect(lastMute()).toBe(false);
    await reportPublish(3);
    await expect(opening).resolves.toBe("applied");
  });

  it("SDK 未上报发布状态时，发布请求被接受后按已开麦处理", async () => {
    await enterLobby();
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: false }]);
    const { opening } = await startOpenMic();
    await advance(1500);
    // 上报等待窗口内保持等待
    expect(latest.micOpen).toBe(true);
    await advance(600);
    await expect(opening).resolves.toBe("applied");
  });

  it("连接已断开时开麦：先重入频道再打开发送", async () => {
    await enterLobby();
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: false }]);
    mocks.rtcConnected = false;
    const { opening } = await startOpenMic();
    expect(joinCalls()).toHaveLength(2);
    expect(joinCalls()[1][0]).toMatchObject({ live: true, role: "BROADCASTER" });
    await advance(2500);
    await expect(opening).resolves.toBe("applied");
  });

  it("恢复流程未能发起发布时开麦返回失败，且不会打开发送", async () => {
    await enterLobby();
    mocks.accessOverride = { accessStatus: "NOT_IN_CHATROOM" };
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: true }]);
    const { opening } = await startOpenMic();
    await expect(opening).resolves.toBe("failed");
    expect(muteCalls()).not.toContain(false);
  });

  it("闭麦立即停止发送，之后的 SDK 事件与巡检都不会重新打开发送", async () => {
    await enterLobby();
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: false }]);
    const { opening } = await startOpenMic();
    await reportPublish(3);
    await expect(opening).resolves.toBe("applied");
    // 开麦后麦位快照刷新会再触发一轮恢复并重复请求发布（SDK 侧幂等，不中断声音）；记录闭麦前的次数
    const unmutesBeforeClose = muteCalls().filter((muted) => !muted).length;
    expect(unmutesBeforeClose).toBeGreaterThan(0);
    await act(async () => {
      await expect(latest.setMicOpen(false)).resolves.toBe("applied");
      await flush();
    });
    expect(lastMute()).toBe(true);
    await reportPublish(1);
    await emit("onTokenWillExpire");
    await advance(95_000);
    // 闭麦之后不再出现任何「打开发送」
    expect(muteCalls().filter((muted) => !muted)).toHaveLength(unmutesBeforeClose);
    expect(lastMute()).toBe(true);
    expect(latest.micOpen).toBe(false);
  });

  it("被管理员下麦后降为观众并停止发送", async () => {
    await enterLobby();
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: false }]);
    await updateSeats([]);
    expect(lastAppliedRole()).toBe("AUDIENCE");
    expect(lastMute()).toBe(true);
    expect(latest.micOpen).toBe(false);
  });

  it("凭证将过期时只换凭证不重入，也不打断正在进行的发送", async () => {
    await enterLobby();
    await updateSeats([{ seatNo: 1, userId: "5", micId: "m1", muted: false }]);
    const { opening } = await startOpenMic();
    await reportPublish(3);
    await expect(opening).resolves.toBe("applied");
    const applied = vi.mocked(rtc.applyVoiceRtcRole).mock.calls.length;
    await emit("onTokenWillExpire");
    expect(vi.mocked(rtc.applyVoiceRtcRole).mock.calls.length).toBe(applied + 1);
    expect(lastAppliedRole()).toBe("BROADCASTER");
    expect(joinCalls()).toHaveLength(1);
    expect(lastMute()).toBe(false);
  });

  it("凭证失效且 SDK 已放弃重连时，用新凭证重入并确认设备归属", async () => {
    await enterLobby();
    mocks.rtcConnected = false;
    const confirmed = vi.mocked(confirmVoiceDevice).mock.calls.length;
    await emit("onTokenExpired");
    expect(joinCalls()).toHaveLength(2);
    expect(joinCalls()[1][0]).toMatchObject({ live: true, role: "AUDIENCE" });
    expect(vi.mocked(confirmVoiceDevice).mock.calls.length).toBeGreaterThan(confirmed);
  });

  it("SDK 自动重连的观察窗口内不打断，超出窗口才重入", async () => {
    await enterLobby();
    vi.mocked(rtc.getVoiceRtcSnapshot).mockImplementation(() => ({ ...mocks.snapshot(), connection: "connecting" as const, connected: false }));
    await emit("onConnectionStateChanged", "connecting");
    await advance(59_000);
    expect(joinCalls()).toHaveLength(1);
    await advance(31_000);
    expect(joinCalls()).toHaveLength(2);
  });

  it("准入返回封禁后终止：清理会话与连接、回到未在房，不再自动恢复", async () => {
    await enterLobby();
    mocks.accessOverride = { accessStatus: "KICKED_BANNED", accessMessage: "你已被移出房间，暂不可重新进入" };
    await emit("onTokenExpired");
    expect(useVoiceRoomSessionStore.getState().activeRoom).toBeNull();
    expect(rtc.leaveVoiceRtc).toHaveBeenCalled();
    expect(leaveVoiceChatRoom).toHaveBeenCalledWith("pz_10_1");
    expect(latest.room).toBeNull();
    expect(latest.error).toBe("你已被移出房间，暂不可重新进入");
    const accessCount = mocks.accessCount;
    await advance(120_000);
    expect(mocks.accessCount).toBe(accessCount);
    expect(joinCalls()).toHaveLength(1);
  });

  it("暂时不在融云聊天室不按退房处理，按退避重试", async () => {
    await enterLobby();
    mocks.accessOverride = { accessStatus: "NOT_IN_CHATROOM" };
    const accessCount = mocks.accessCount;
    await emit("onTokenExpired");
    expect(useVoiceRoomSessionStore.getState().activeRoom?.roomId).toBe("10");
    expect(rtc.leaveVoiceRtc).not.toHaveBeenCalled();
    expect(latest.room?.id).toBe("10");
    await advance(1999);
    expect(mocks.accessCount).toBe(accessCount + 1);
    await advance(1);
    expect(mocks.accessCount).toBe(accessCount + 2);
    expect(useVoiceRoomSessionStore.getState().activeRoom?.roomId).toBe("10");
  });

  it("主动退房：退房请求期间不再发起恢复，成功后清理连接与会话", async () => {
    await enterLobby();
    let finishLeave!: () => void;
    vi.mocked(voiceRoomApi.leave).mockImplementationOnce(() => new Promise<void>((resolve) => { finishLeave = () => resolve(undefined); }));
    const accessCount = mocks.accessCount;
    let leaving!: Promise<void>;
    await act(async () => {
      leaving = latest.leave();
      await flush();
    });
    await emit("onTokenExpired");
    await advance(35_000);
    expect(mocks.accessCount).toBe(accessCount);
    expect(rtc.leaveVoiceRtc).not.toHaveBeenCalled();
    await act(async () => {
      finishLeave();
      await leaving;
      await flush();
    });
    expect(useVoiceRoomSessionStore.getState().activeRoom).toBeNull();
    expect(rtc.leaveVoiceRtc).toHaveBeenCalled();
  });

  it("退房失败：用户仍在房内，恢复语音连接调度", async () => {
    await enterLobby();
    vi.mocked(voiceRoomApi.leave).mockRejectedValueOnce(new Error("网络异常"));
    const accessCount = mocks.accessCount;
    await act(async () => {
      await expect(latest.leave()).rejects.toThrow("网络异常");
      await flush();
    });
    expect(useVoiceRoomSessionStore.getState().activeRoom?.roomId).toBe("10");
    expect(rtc.leaveVoiceRtc).not.toHaveBeenCalled();
    // 退房失败后立即核对一次连接
    expect(mocks.accessCount).toBe(accessCount + 1);
  });

  it("会话被外部结束（被踢、被拉黑、多端校正）后停止恢复并清理连接，大厅回到未在房", async () => {
    await enterLobby();
    const accessCount = mocks.accessCount;
    await act(async () => {
      useVoiceRoomSessionStore.getState().clearActiveRoom("10");
      await flush();
    });
    expect(rtc.leaveVoiceRtc).toHaveBeenCalled();
    expect(leaveVoiceChatRoom).toHaveBeenCalledWith("pz_10_1");
    expect(latest.room).toBeNull();
    await emit("onTokenExpired");
    await advance(35_000);
    expect(mocks.accessCount).toBe(accessCount);
  });
  it("成员离房立即移除，迟到的成员和麦位快照不能复活收礼人", async () => {
    const snapshot = { roomVersion: "1", members: [{ userId: "7", nickname: "离房成员" }] };
    vi.mocked(voiceRoomApi.getRoomMembers).mockResolvedValue(snapshot);
    mocks.seats = [{ seatNo: 1, userId: "7", micId: "mic7", muted: false }];
    try {
      await enterLobby();
      expect(latest.members.some((member) => member.userId === "7")).toBe(true);
      let finish!: (result: typeof snapshot) => void;
      vi.mocked(voiceRoomApi.getRoomMembers).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
      let refreshing!: Promise<boolean>;
      await act(async () => { refreshing = latest.refreshRoom(); await flush(); });
      await act(async () => {
        mocks.memberListeners.forEach((listener) => listener("pz_10_1", [{ userId: "7", actionType: 2 }]));
        await flush();
      });
      expect(latest.members.some((member) => member.userId === "7")).toBe(false);
      await act(async () => { finish(snapshot); await refreshing; await flush(); });
      expect(latest.members.some((member) => member.userId === "7")).toBe(false);
    } finally {
      vi.mocked(voiceRoomApi.getRoomMembers).mockResolvedValue({ roomVersion: "1", members: [] });
    }
  });

});
