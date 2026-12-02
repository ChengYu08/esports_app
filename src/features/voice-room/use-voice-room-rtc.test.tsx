import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rtcMocks = vi.hoisted(() => ({
  callbacks: null as null | Record<string, (...args: never[]) => void>,
  connected: true,
}));

vi.mock("@esports/auth", () => ({ useAuthStore: { getState: () => ({ accessToken: "token", user: { id: "5" } }) } }));
vi.mock("@/features/auth/client-auth.api", () => ({ clientAuthApi: { getUserProfiles: vi.fn(async () => []) } }));
vi.mock("@/features/auth/user-profile-store", () => ({
  useUserProfileStore: {
    getState: () => ({
      splitByCache: () => ({ cached: [], missing: [] }),
      hydrateProfiles: vi.fn(async () => []),
      byId: {},
    }),
  },
}));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/core/logging/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("./ensure-real-name-before-enter", () => ({ promptSelfRealNameIfNeeded: vi.fn(async () => false) }));
vi.mock("./voice-room-device", () => ({
  checkVoiceDeviceRelease: vi.fn(async () => undefined),
  confirmVoiceDevice: vi.fn(async () => undefined),
}));
vi.mock("./voice-room-rongcloud", () => ({
  getVoiceChatHistory: vi.fn(async () => []),
  joinVoiceChatRoom: vi.fn(async () => null),
  leaveVoiceChatRoom: vi.fn(async () => undefined),
  subscribeVoiceChatMembers: vi.fn(() => () => undefined),
}));
vi.mock("./voice-room-rtc", () => ({
  clearVoiceRtcCallbacks: vi.fn(),
  getVoiceRtcMuted: vi.fn(() => true),
  getVoiceRtcRemoteUserIds: vi.fn(() => []),
  getVoiceRtcSnapshot: vi.fn(() => ({
    channelName: "pz_1_1",
    uid: 5,
    live: false,
    role: null,
    publishState: null,
    connection: rtcMocks.connected ? "connected" : "failed",
    connected: rtcMocks.connected,
  })),
  joinVoiceRtc: vi.fn(async (options: { callbacks?: Record<string, (...args: never[]) => void> }) => {
    rtcMocks.callbacks = options.callbacks ?? null;
    return true;
  }),
  leaveVoiceRtc: vi.fn(async () => undefined),
  muteVoiceRtc: vi.fn(() => 0),
  renewVoiceRtcToken: vi.fn(async () => 0),
}));
vi.mock("./voice-room.api", () => ({
  voiceRoomApi: {
    getDetail: vi.fn(async () => roomData),
    prepareJoin: vi.fn(async () => roomData),
    getRtcToken: vi.fn(async () => ({ accessStatus: "READY", token: "token-1", channelName: "pz_1_1", uid: 5 })),
    getRoomMembers: vi.fn(async () => ({ roomVersion: "1", members: [] })),
  },
}));

const roomData = { id: "1", roomVersion: "1", roomName: "语聊房", creatorUserId: "9", serviceUserId: null, rongChatroomId: "pz_1_1", rtcChannelName: "pz_1_1" };

const { useVoiceRoomRtc } = await import("./use-voice-room-rtc");
const { joinVoiceRtc, renewVoiceRtcToken } = await import("./voice-room-rtc");
const { confirmVoiceDevice } = await import("./voice-room-device");
const { voiceRoomApi } = await import("./voice-room.api");
const { useVoiceRoomSessionStore } = await import("./voice-room-session");

/** 让进房流程里的多步 await 全部推进完 */
async function flush() {
  for (let index = 0; index < 60; index += 1) {
    await Promise.resolve();
  }
}

/** 挂载个人语聊房并等进房流程完成，返回声网回调以便触发凭证事件 */
async function enterRoom() {
  // 与真实页面一致：props 引用保持稳定，否则进房 effect 会每帧重跑
  const props = {
    roomId: "1",
    accessToken: "token",
    currentUser: { id: "5", nickname: "我" },
    room: null,
    invitedRoomVersion: undefined,
    routeScene: undefined,
    routeRequestNo: undefined,
    routeExpireTime: undefined,
    routeGameId: undefined,
    routeGameName: undefined,
    routeGameIconUrl: undefined,
    kickedRef: { current: false },
    setRoom: vi.fn(),
    setMembers: vi.fn(),
    setMessages: vi.fn(),
  };
  function Component() {
    useVoiceRoomRtc(props);
    return null;
  }
  let renderer!: ReturnType<typeof create>;
  await act(async () => {
    renderer = create(<Component />);
    await flush();
  });
  expect(joinVoiceRtc).toHaveBeenCalledTimes(1);
  expect(useVoiceRoomSessionStore.getState().activeRoom?.roomId).toBe("1");
  return renderer;
}

/** 触发一次声网回调并等续期流程推进完 */
async function emit(event: "onTokenWillExpire" | "onTokenExpired") {
  await act(async () => {
    rtcMocks.callbacks?.[event]?.();
    await flush();
  });
}

describe("个人语聊房凭证续期", () => {
  const readyAccess = { accessStatus: "READY", token: "token-1", channelName: "pz_1_1", uid: 5 };
  beforeEach(() => {
    vi.clearAllMocks();
    rtcMocks.connected = true;
    rtcMocks.callbacks = null;
    // clearAllMocks 不会重置实现：这里恢复默认实现，避免上个用例的失败实现泄漏
    vi.mocked(voiceRoomApi.getRtcToken).mockReset().mockResolvedValue(readyAccess);
    vi.mocked(renewVoiceRtcToken).mockReset().mockResolvedValue(0);
    useVoiceRoomSessionStore.setState({ activeRoom: null, joiningRoom: null });
  });
  afterEach(async () => {
    vi.useRealTimers();
    useVoiceRoomSessionStore.setState({ activeRoom: null, joiningRoom: null });
  });

  it("凭证将过期时重新向后端准入并静默续期，不重入频道", async () => {
    await enterRoom();
    await emit("onTokenWillExpire");
    expect(voiceRoomApi.getRtcToken).toHaveBeenCalledTimes(2);
    expect(renewVoiceRtcToken).toHaveBeenCalledWith("pz_1_1", "token-1");
    expect(joinVoiceRtc).toHaveBeenCalledTimes(1);
    expect(confirmVoiceDevice).toHaveBeenCalledTimes(1);
  });

  it("凭证已失效且 SDK 已放弃重连时，用新凭证重入并确认设备归属", async () => {
    await enterRoom();
    rtcMocks.connected = false;
    await emit("onTokenExpired");
    expect(joinVoiceRtc).toHaveBeenCalledTimes(2);
    expect(renewVoiceRtcToken).not.toHaveBeenCalled();
    expect(confirmVoiceDevice).toHaveBeenCalledTimes(2);
  });

  it("续期失败按退避重试，成功后停止", async () => {
    vi.useFakeTimers();
    vi.mocked(renewVoiceRtcToken).mockRejectedValueOnce(new Error("网络异常"));
    await enterRoom();
    await emit("onTokenWillExpire");
    expect(renewVoiceRtcToken).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(renewVoiceRtcToken).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await flush();
    });
    expect(renewVoiceRtcToken).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
      await flush();
    });
    expect(renewVoiceRtcToken).toHaveBeenCalledTimes(2);
  });

  it("明确失去资格后停止续期，交由踢出通知收尾", async () => {
    vi.useFakeTimers();
    vi.mocked(voiceRoomApi.getRtcToken)
      .mockResolvedValueOnce(readyAccess)
      .mockResolvedValue({ accessStatus: "KICKED_BANNED", accessMessage: "你已被移出房间，暂不可重新进入" });
    await enterRoom();
    await emit("onTokenWillExpire");
    expect(renewVoiceRtcToken).not.toHaveBeenCalled();
    await emit("onTokenExpired");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
      await flush();
    });
    expect(voiceRoomApi.getRtcToken).toHaveBeenCalledTimes(2);
    expect(renewVoiceRtcToken).not.toHaveBeenCalled();
  });

  it("暂时不在融云聊天室属于可恢复状态：不停止续期，按退避重试", async () => {
    vi.useFakeTimers();
    const notInChatroom = { accessStatus: "NOT_IN_CHATROOM", accessMessage: "用户已不在融云聊天室" };
    vi.mocked(voiceRoomApi.getRtcToken)
      .mockResolvedValueOnce(readyAccess)
      .mockResolvedValueOnce(notInChatroom)
      .mockResolvedValue(readyAccess);
    await enterRoom();
    await emit("onTokenWillExpire");
    expect(renewVoiceRtcToken).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await flush();
    });
    expect(voiceRoomApi.getRtcToken).toHaveBeenCalledTimes(3);
    expect(renewVoiceRtcToken).toHaveBeenCalledWith("pz_1_1", "token-1");
  });

  it("退出页面后不再续期", async () => {
    const renderer = await enterRoom();
    const callbacks = rtcMocks.callbacks;
    await act(async () => {
      renderer.unmount();
    });
    await act(async () => {
      callbacks?.onTokenWillExpire?.();
      await flush();
    });
    expect(voiceRoomApi.getRtcToken).toHaveBeenCalledTimes(1);
    expect(renewVoiceRtcToken).not.toHaveBeenCalled();
  });
});
