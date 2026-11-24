import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@/core/logging/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("./voice-room-background", () => ({
  startVoiceRoomBackground: vi.fn(async () => undefined),
  stopVoiceRoomBackground: vi.fn(async () => undefined),
  updateVoiceRoomMicrophone: vi.fn(async () => undefined),
}));
vi.mock("./voice-room-audio-settings", () => ({
  clampMicVolume: (value: number) => value,
  clampPlaybackVolume: (value: number) => value,
  loadVoiceAudioPrefs: vi.fn(async () => ({ micVolume: 100, playbackVolume: 100, noiseSuppression: true, speakerphone: true })),
}));
vi.mock("./voice-room-video-audio-session", () => ({ setVoiceRoomOwnsAudioSession: vi.fn() }));

// 假引擎与枚举需在 vi.mock 工厂外可访问，用 hoisted 容器持有
const agoraMocks = vi.hoisted(() => {
  const enums = {
    ChannelProfileType: { ChannelProfileCommunication: 0, ChannelProfileLiveBroadcasting: 1 },
    AudioScenarioType: { AudioScenarioChatroom: 3 },
    ClientRoleType: { ClientRoleBroadcaster: 1, ClientRoleAudience: 2 },
    AudienceLatencyLevelType: { AudienceLatencyLevelUltraLowLatency: 2 },
    ConnectionStateType: {
      ConnectionStateDisconnected: 1,
      ConnectionStateConnecting: 2,
      ConnectionStateConnected: 3,
      ConnectionStateReconnecting: 4,
      ConnectionStateFailed: 5,
    },
    ConnectionChangedReasonType: {
      ConnectionChangedBannedByServer: 3,
      ConnectionChangedInvalidToken: 8,
      ConnectionChangedTokenExpired: 9,
      ConnectionChangedRejectedByServer: 10,
      ConnectionChangedSameUidLogin: 19,
    },
  };
  type EventHandler = Record<string, ((...args: never[]) => void) | undefined>;
  type MediaOptions = { autoSubscribeAudio?: boolean; publishMicrophoneTrack?: boolean; clientRoleType?: number };
  function createEngine() {
    let handler: EventHandler = {};
    let state = 1;
    const engine = {
      calls: [] as string[],
      handler: null as EventHandler | null,
      joinOptions: null as MediaOptions | null,
      joinCode: 0,
      roleCode: 0,
      initialize: () => 0,
      setChannelProfile: (profile: number) => {
        engine.calls.push(`setChannelProfile:${profile}`);
        return 0;
      },
      setAudioScenario: () => 0,
      enableAudio: () => 0,
      setEnableSpeakerphone: () => 0,
      adjustRecordingSignalVolume: () => 0,
      adjustPlaybackSignalVolume: () => 0,
      setAINSMode: () => 0,
      registerEventHandler: (next: EventHandler) => {
        handler = next;
        engine.handler = next;
      },
      unregisterEventHandler: () => {
        engine.calls.push("unregisterEventHandler");
      },
      enableAudioVolumeIndication: () => 0,
      getConnectionState: () => state,
      setConnectionState: (next: number) => {
        state = next;
      },
      /** 按 SDK 回调签名触发已注册的事件处理器 */
      emit: (event: string, ...args: unknown[]) => {
        handler[event]?.(...(args as never[]));
      },
      joinChannel: (token: string, channel: string, uid: number, options: MediaOptions) => {
        engine.calls.push("joinChannel");
        engine.joinOptions = options;
        void token;
        void channel;
        void uid;
        state = 2;
        return engine.joinCode;
      },
      leaveChannel: () => {
        engine.calls.push("leaveChannel");
        state = 1;
        engine.emit("onConnectionStateChanged", {}, 1, 5);
        return 0;
      },
      release: () => {
        engine.calls.push("release");
        return 0;
      },
      renewToken: () => {
        engine.calls.push("renewToken");
        return 0;
      },
      setClientRole: (role: number) => {
        engine.calls.push(`setClientRole:${role}`);
        return engine.roleCode;
      },
      updateChannelMediaOptions: (options: MediaOptions) => {
        engine.calls.push(`updateChannelMediaOptions:${options.publishMicrophoneTrack}`);
        return 0;
      },
      muteLocalAudioStream: (mute: boolean) => {
        engine.calls.push(`muteLocalAudioStream:${mute}`);
        return 0;
      },
    };
    return engine;
  }
  return {
    current: null as ReturnType<typeof createEngine> | null,
    requireAppId: false,
    createEngine,
    module: {
      ...enums,
      StreamPublishState: { PubStateIdle: 0, PubStateNoPublished: 1, PubStatePublishing: 2, PubStatePublished: 3 },
      AudioAinsMode: { AinsModeBalanced: 0 },
      createAgoraRtcEngine: () => {
        agoraMocks.current = agoraMocks.createEngine();
        return agoraMocks.current;
      },
    },
  };
});

// 声网 SDK 经间接模块加载，这里整体替换为假模块
vi.mock("./voice-rtc-sdk", () => ({ loadAgoraModule: (appId?: string) => agoraMocks.requireAppId && !appId ? null : agoraMocks.module }));

const {
  applyVoiceRtcRole,
  getVoiceRtcSnapshot,
  joinVoiceRtc,
  leaveVoiceRtc,
  muteVoiceRtc,
  renewVoiceRtcToken,
} = await import("./voice-room-rtc");

const CHANNEL = "pz_1_1";
const UID = 7;

/** 让串行队列与内部 await 全部推进完 */
async function settle() {
  for (let index = 0; index < 50; index += 1) {
    await Promise.resolve();
  }
}

/** 进房并模拟 SDK 上报接入成功，返回假引擎 */
async function joinAndConnect(options: { appId?: string; channelName?: string; uid?: number; live?: boolean; role?: "BROADCASTER" | "AUDIENCE"; token?: string; callbacks?: Parameters<typeof joinVoiceRtc>[0]["callbacks"] }) {
  const joining = joinVoiceRtc({ token: "token-a", channelName: CHANNEL, uid: UID, ...options });
  await settle();
  const engine = agoraMocks.current;
  if (!engine) {
    throw new Error("引擎未创建");
  }
  engine.setConnectionState(3);
  engine.emit("onJoinChannelSuccess", { channelId: options?.channelName ?? CHANNEL, localUid: options?.uid ?? UID });
  await expect(joining).resolves.toBe(true);
  await settle();
  return engine;
}

/** 进房之后的 SDK 调用（不含建连阶段） */
function afterJoin(engine: ReturnType<typeof agoraMocks.createEngine>) {
  return engine.calls.slice(engine.calls.indexOf("joinChannel") + 1);
}

describe("声网连接（个人语聊房）", () => {
  beforeEach(async () => {
    await leaveVoiceRtc();
    agoraMocks.current = null;
  });
  afterEach(async () => {
    await leaveVoiceRtc();
  });

  it("保持通信场景进房，不设置用户角色（对齐 PC 端个人房 rtc 模式）", async () => {
    const engine = await joinAndConnect({ channelName: "pz_9_1" });
    expect(engine.calls).toContain("setChannelProfile:0");
    expect(engine.calls.some((call) => call.startsWith("setClientRole"))).toBe(false);
    expect(engine.joinOptions).toEqual({ autoSubscribeAudio: true, publishMicrophoneTrack: false, clientRoleType: 1 });
    expect(getVoiceRtcSnapshot()).toMatchObject({ live: false, role: null, connected: true });
  });

  it("通信场景下开麦直接打开发送", async () => {
    await joinAndConnect({ channelName: "pz_9_1" });
    expect(muteVoiceRtc(false)).toBe(0);
  });

  it("连接未就绪时续签直接失败，不会把凭证交给别的连接", async () => {
    await expect(renewVoiceRtcToken(CHANNEL, "token-b")).resolves.toBe(-1);
    await joinAndConnect({});
    await expect(renewVoiceRtcToken("pz_2_2", "token-b")).resolves.toBe(-1);
    expect(agoraMocks.current && afterJoin(agoraMocks.current)).not.toContain("renewToken");
  });
});

describe("声网连接（频道直播场景）", () => {
  beforeEach(async () => {
    await leaveVoiceRtc();
    agoraMocks.current = null;
  });
  afterEach(async () => {
    await leaveVoiceRtc();
  });

  it("进房前先设直播场景并按服务端资格设定角色，进房后默认不发送", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    expect(engine.calls).toEqual(["setChannelProfile:1", "setClientRole:2", "joinChannel"]);
    expect(engine.joinOptions).toEqual({ autoSubscribeAudio: true, publishMicrophoneTrack: false, clientRoleType: 2 });
    expect(getVoiceRtcSnapshot()).toMatchObject({ live: true, role: 2, connected: true, publishState: null });
  });

  it("本地未配置 App ID 时，服务端 App ID 建立的连接仍可读取状态并切换角色", async () => {
    agoraMocks.requireAppId = true;
    try {
      const engine = await joinAndConnect({ appId: "server-app-id", live: true, role: "AUDIENCE" });
      expect(getVoiceRtcSnapshot()).toMatchObject({ connected: true, role: 2 });
      const applying = applyVoiceRtcRole(CHANNEL, "publisher-token", "BROADCASTER");
      await settle();
      engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "publisher-token", 0);
      await settle();
      engine.emit("onClientRoleChanged", { channelId: CHANNEL }, 2, 1, {});
      await expect(applying).resolves.toBe(true);
      expect(muteVoiceRtc(false)).toBe(0);
    } finally {
      await leaveVoiceRtc();
      agoraMocks.requireAppId = false;
    }
  });

  it("观众不能打开发送", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    expect(muteVoiceRtc(false)).not.toBe(0);
    expect(afterJoin(engine)).not.toContain("muteLocalAudioStream:false");
  });

  it("上麦先换成发布凭证再升主播，收到 SDK 角色回调后才算完成", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    let done: boolean | undefined;
    const applying = applyVoiceRtcRole(CHANNEL, "publisher-token", "BROADCASTER").then((success) => {
      done = success;
    });
    await settle();
    // 凭证必须先于角色生效：续签结果上报前不切角色
    expect(afterJoin(engine)).toEqual(["renewToken"]);
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "publisher-token", 0);
    await settle();
    expect(afterJoin(engine)).toEqual(["renewToken", "setClientRole:1"]);
    // 续签成功但角色未确认：仍不能开麦
    expect(done).toBeUndefined();
    expect(muteVoiceRtc(false)).not.toBe(0);
    engine.emit("onClientRoleChanged", { channelId: CHANNEL }, 2, 1, {});
    await applying;
    expect(done).toBe(true);
    expect(getVoiceRtcSnapshot()).toMatchObject({ role: 1 });
    expect(muteVoiceRtc(false)).toBe(0);
  });

  it("下麦先停止发送，再换成观众凭证并降为观众", async () => {
    const engine = await joinAndConnect({ live: true, role: "BROADCASTER" });
    expect(muteVoiceRtc(false)).toBe(0);
    const before = engine.calls.length;
    const applying = applyVoiceRtcRole(CHANNEL, "audience-token", "AUDIENCE");
    await settle();
    expect(engine.calls.slice(before)).toEqual([
      "muteLocalAudioStream:true",
      "updateChannelMediaOptions:false",
      "renewToken",
    ]);
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "audience-token", 0);
    await settle();
    expect(engine.calls.slice(before)).toEqual([
      "muteLocalAudioStream:true",
      "updateChannelMediaOptions:false",
      "renewToken",
      "setClientRole:2",
    ]);
    engine.emit("onClientRoleChanged", { channelId: CHANNEL }, 1, 2, {});
    await expect(applying).resolves.toBe(true);
    expect(getVoiceRtcSnapshot()).toMatchObject({ role: 2 });
  });

  it("凭证续签失败时不切换角色", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    const applying = applyVoiceRtcRole(CHANNEL, "bad-token", "BROADCASTER");
    await settle();
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "bad-token", 3);
    await expect(applying).resolves.toBe(false);
    expect(afterJoin(engine)).not.toContain("setClientRole:1");
    expect(getVoiceRtcSnapshot()).toMatchObject({ role: 2 });
  });

  it("SDK 报告角色切换失败时返回失败并采用 SDK 报告的当前角色", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    const applying = applyVoiceRtcRole(CHANNEL, "publisher-token", "BROADCASTER");
    await settle();
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "publisher-token", 0);
    await settle();
    engine.emit("onClientRoleChangeFailed", { channelId: CHANNEL }, 2, 2);
    await expect(applying).resolves.toBe(false);
    expect(getVoiceRtcSnapshot()).toMatchObject({ role: 2 });
  });

  it("SDK 同步拒绝切角色时返回失败", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    engine.roleCode = -5;
    const applying = applyVoiceRtcRole(CHANNEL, "publisher-token", "BROADCASTER");
    await settle();
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "publisher-token", 0);
    await expect(applying).resolves.toBe(false);
  });

  it("角色未在限时内确认时返回失败，交由上层重入恢复", async () => {
    vi.useFakeTimers();
    try {
      const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
      const applying = applyVoiceRtcRole(CHANNEL, "publisher-token", "BROADCASTER");
      await settle();
      engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "publisher-token", 0);
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(applying).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("未连接时切角色不生效，由上层重入频道", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    engine.setConnectionState(1);
    await expect(applyVoiceRtcRole(CHANNEL, "publisher-token", "BROADCASTER")).resolves.toBe(false);
    expect(afterJoin(engine)).not.toContain("setClientRole:1");
  });

  it("角色已是目标时只续签凭证，不重复请求 SDK 切角色", async () => {
    const engine = await joinAndConnect({ live: true, role: "BROADCASTER" });
    const applying = applyVoiceRtcRole(CHANNEL, "fresh-token", "BROADCASTER");
    await settle();
    expect(afterJoin(engine)).toEqual(["renewToken"]);
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "fresh-token", 0);
    await expect(applying).resolves.toBe(true);
  });

  it("同一频道同一账号仍在连接中时重复进房幂等，只按新资格切角色", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    const rejoining = joinVoiceRtc({ token: "publisher-token", channelName: CHANNEL, uid: UID, live: true, role: "BROADCASTER" });
    await settle();
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "publisher-token", 0);
    await settle();
    engine.emit("onClientRoleChanged", { channelId: CHANNEL }, 2, 1, {});
    await expect(rejoining).resolves.toBe(true);
    expect(afterJoin(engine)).toEqual(["renewToken", "setClientRole:1"]);
  });

  it("force 重入绕过幂等分支：观众连接上角色切换未确认时必须重建频道", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    // 模拟角色切换未获确认：SDK 侧仍是观众，协调器未确认主播
    const rejoining = joinVoiceRtc({ token: "publisher-token", channelName: CHANNEL, uid: UID, live: true, role: "BROADCASTER", force: true });
    await settle();
    // force 必须先离开旧频道再重建，不能留在观众连接上反复切角色
    // force 必须先完整退出旧频道（leave → 注销事件 → release）再以主播身份重建
    expect(engine.calls.slice(engine.calls.indexOf("joinChannel") + 1)).toEqual([
      "leaveChannel",
      "unregisterEventHandler",
      "release",
    ]);
    engine.setConnectionState(3);
    const rebuilt = agoraMocks.current;
    expect(rebuilt).not.toBe(engine);
    expect(rebuilt?.calls).toEqual(["setChannelProfile:1", "setClientRole:1", "joinChannel"]);
    rebuilt?.emit("onJoinChannelSuccess", { channelId: CHANNEL, localUid: UID });
    await expect(rejoining).resolves.toBe(true);
    expect(rebuilt?.joinOptions).toEqual({ autoSubscribeAudio: true, publishMicrophoneTrack: false, clientRoleType: 1 });
  });

  it("续签结果以 SDK 回调为准", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    const failed = renewVoiceRtcToken(CHANNEL, "expired-token");
    await settle();
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "expired-token", 2);
    await expect(failed).resolves.toBe(2);
    const succeeded = renewVoiceRtcToken(CHANNEL, "fresh-token");
    await settle();
    engine.emit("onRenewTokenResult", { channelId: CHANNEL }, "fresh-token", 0);
    await expect(succeeded).resolves.toBe(0);
  });

  it("连接因凭证无效而变化时，进行中的续签按失败结束", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    const renewing = renewVoiceRtcToken(CHANNEL, "bad-token");
    await settle();
    engine.emit("onConnectionStateChanged", { channelId: CHANNEL }, 5, 8);
    await expect(renewing).resolves.not.toBe(0);
  });

  it("退房立即使未完成的续签等待结束", async () => {
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE" });
    const renewing = renewVoiceRtcToken(CHANNEL, "token-b");
    await settle();
    await leaveVoiceRtc();
    await expect(renewing).resolves.toBe(-1);
    expect(engine.calls).toContain("release");
    expect(getVoiceRtcSnapshot()).toMatchObject({ connected: false, channelName: null });
  });

  it("把 Token 到期与连接被拒的 SDK 回调按语义转发给上层", async () => {
    const callbacks = {
      onTokenWillExpire: vi.fn(),
      onTokenExpired: vi.fn(),
      onConnectionRejected: vi.fn(),
      onConnectionStateChanged: vi.fn(),
    };
    const engine = await joinAndConnect({ live: true, role: "AUDIENCE", callbacks });
    engine.emit("onTokenPrivilegeWillExpire", { channelId: CHANNEL }, "token-a");
    engine.emit("onRequestToken", { channelId: CHANNEL });
    engine.emit("onConnectionStateChanged", { channelId: CHANNEL }, 1, 19);
    expect(callbacks.onTokenWillExpire).toHaveBeenCalledTimes(1);
    expect(callbacks.onTokenExpired).toHaveBeenCalledTimes(1);
    expect(callbacks.onConnectionRejected).toHaveBeenCalledWith("same-uid");
    expect(callbacks.onConnectionStateChanged).toHaveBeenLastCalledWith("failed");
  });

  it("发布状态只接受当前连接的回调并转发给上层", async () => {
    const callbacks = { onAudioPublishStateChanged: vi.fn() };
    const engine = await joinAndConnect({ live: true, role: "BROADCASTER", callbacks });
    engine.emit("onAudioPublishStateChanged", "pz_2_2", 0, 3, 10);
    expect(callbacks.onAudioPublishStateChanged).not.toHaveBeenCalled();
    engine.emit("onAudioPublishStateChanged", CHANNEL, 1, 2, 10);
    engine.emit("onAudioPublishStateChanged", CHANNEL, 2, 3, 120);
    expect(callbacks.onAudioPublishStateChanged).toHaveBeenNthCalledWith(1, 2);
    expect(callbacks.onAudioPublishStateChanged).toHaveBeenNthCalledWith(2, 3);
    expect(getVoiceRtcSnapshot()).toMatchObject({ publishState: 3 });
  });

  it("重新进房后旧连接的事件处理器不再影响当前连接", async () => {
    const firstCallbacks = { onAudioPublishStateChanged: vi.fn() };
    const first = await joinAndConnect({ live: true, role: "AUDIENCE", callbacks: firstCallbacks });
    await leaveVoiceRtc();
    const secondCallbacks = { onAudioPublishStateChanged: vi.fn() };
    const second = await joinAndConnect({ live: true, role: "BROADCASTER", callbacks: secondCallbacks });
    const stalePublishEvent = first.handler?.onAudioPublishStateChanged as unknown as ((channel: string, oldState: number, newState: number, elapsed: number) => void) | undefined;
    stalePublishEvent?.(CHANNEL, 1, 3, 10);
    expect(firstCallbacks.onAudioPublishStateChanged).not.toHaveBeenCalled();
    expect(secondCallbacks.onAudioPublishStateChanged).not.toHaveBeenCalled();
    second.emit("onAudioPublishStateChanged", CHANNEL, 1, 3, 10);
    expect(secondCallbacks.onAudioPublishStateChanged).toHaveBeenCalledWith(3);
  });
});
