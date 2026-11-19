import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAppConfirm } from "@/shared/ui/app-confirm";

const mocks = vi.hoisted(() => ({
  authState: {
    accessToken: "token" as string | null,
    user: { id: "user-1", isRealName: 1 },
  },
  joinedRoom: null as Record<string, unknown> | null,
  joinedRoomAfterExit: null as Record<string, unknown> | null,
  exitCount: 0,
  exitError: null as Error | null,
  deviceError: null as Error | null,
}));

vi.mock("@esports/auth", () => ({
  useAuthStore: { getState: () => mocks.authState },
}));

vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock("react-native-root-toast", () => ({
  default: {
    show: vi.fn(),
    durations: { SHORT: 2000, LONG: 3500 },
    positions: { CENTER: 0 },
  },
}));

// 避免 ApiError → axios-instance → env → react-native 解析失败
vi.mock("@/core/network/api-client", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code?: string;
    constructor(message: string, status: number, code?: string) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code;
    }
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: null, refetch: vi.fn() }),
}));

vi.mock("@/features/activity/api/activity.api", () => ({
  publishActivity: vi.fn(),
}));

vi.mock("@/features/match/api/match.api", () => ({
  fetchActiveQuickMatch: vi.fn(),
}));

vi.mock("@/features/match/enter-audition-room", () => ({
  openAuditionRoom: vi.fn(),
}));

vi.mock("@/features/voice-room/ensure-real-name-before-enter", () => ({
  ensureRealNameBeforeVoiceRoomEnter: vi.fn(async () => true),
  promptSelfRealNameIfNeeded: vi.fn(async () => false),
}));

vi.mock("@/features/voice-room/voice-room.api", () => ({
  resolveVoiceRoomId: (value: unknown) => {
    if (!value || typeof value !== "object") return null;
    const room = value as Record<string, unknown>;
    const id = room.id ?? room.roomId ?? room.voiceRoomId;
    return id == null ? null : String(id);
  },
  voiceRoomApi: {
    getJoinedRoom: vi.fn(async () =>
      mocks.exitCount > 0 ? mocks.joinedRoomAfterExit : mocks.joinedRoom,
    ),
  },
}));

vi.mock("@/features/voice-room/exit-voice-room", () => ({
  exitVoiceRoom: vi.fn(async () => {
    if (mocks.exitError) throw mocks.exitError;
    mocks.exitCount += 1;
  }),
}));

vi.mock("@/features/voice-room/voice-room-session", () => ({
  useVoiceRoomSessionStore: { getState: () => ({ activeRoom: null }) },
}));

vi.mock("@/features/voice-room/voice-room-device", () => ({
  ensureVoiceDevice: vi.fn(async () => {
    if (mocks.deviceError) throw mocks.deviceError;
    return null;
  }),
}));

vi.mock("@/shared/navigation/require-login", () => ({
  requireLogin: vi.fn(() => true),
}));

const { leaveCurrentRoomIfNeeded } = await import("./use-seckill-join");
const Toast = (await import("react-native-root-toast")).default;
const { exitVoiceRoom } = await import("@/features/voice-room/exit-voice-room");
const { ensureVoiceDevice } = await import("@/features/voice-room/voice-room-device");
const { voiceRoomApi } = await import("@/features/voice-room/voice-room.api");

async function waitForConfirmDialog() {
  await vi.waitFor(() => {
    expect(useAppConfirm.getState().options).not.toBeNull();
  });
  return useAppConfirm.getState().options!;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authState.accessToken = "token";
  mocks.authState.user = { id: "user-1", isRealName: 1 };
  mocks.joinedRoom = null;
  mocks.joinedRoomAfterExit = null;
  mocks.exitCount = 0;
  mocks.exitError = null;
  mocks.deviceError = null;
  useAppConfirm.getState().settle(false);
});

describe("leaveCurrentRoomIfNeeded", () => {
  it("无当前房：不弹确认、不 exit，返回 true", async () => {
    await expect(leaveCurrentRoomIfNeeded("token")).resolves.toBe(true);
    expect(ensureVoiceDevice).toHaveBeenCalledWith("token");
    expect(useAppConfirm.getState().options).toBeNull();
    expect(exitVoiceRoom).not.toHaveBeenCalled();
  });

  it("设备交接取消/失败：Toast 拦截，不查 joined/current，返回 false", async () => {
    mocks.deviceError = new Error("已取消设备切换");

    await expect(leaveCurrentRoomIfNeeded("token")).resolves.toBe(false);
    expect(voiceRoomApi.getJoinedRoom).not.toHaveBeenCalled();
    expect(useAppConfirm.getState().options).toBeNull();
    expect(Toast.show).toHaveBeenCalledWith("已取消设备切换", expect.anything());
  });

  it("在房取消：不 exit，返回 false", async () => {
    mocks.joinedRoom = {
      id: "old-room",
      roomVersion: "1",
      creatorUserId: "other",
    };

    const flow = leaveCurrentRoomIfNeeded("token");
    const options = await waitForConfirmDialog();
    expect(options.title).toBe("切换语聊房");
    expect(options.message).toContain("退出当前语聊房");
    useAppConfirm.getState().settle(false);

    await expect(flow).resolves.toBe(false);
    expect(exitVoiceRoom).not.toHaveBeenCalled();
  });

  it("在房确认：先 exit 再返回 true", async () => {
    mocks.joinedRoom = {
      id: "old-room",
      roomVersion: "1",
      creatorUserId: "user-1",
      roomType: "PERSONAL",
    };
    mocks.joinedRoomAfterExit = null;

    const flow = leaveCurrentRoomIfNeeded("token");
    const options = await waitForConfirmDialog();
    expect(options.title).toBe("切换语聊房");
    expect(options.message).toContain("关闭你创建的语聊房");
    expect(options.confirmText).toBe("继续");
    useAppConfirm.getState().settle(true);

    await expect(flow).resolves.toBe(true);
    expect(exitVoiceRoom).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: "old-room", roomVersion: "1" }),
      "user-1",
      "token",
    );
  });

  it("接待中：Toast 拦截、不弹确认、不 exit", async () => {
    mocks.joinedRoom = {
      id: "old-room",
      roomVersion: "1",
      creatorUserId: "other",
      serviceUserId: "user-1",
    };

    await expect(leaveCurrentRoomIfNeeded("token")).resolves.toBe(false);
    expect(useAppConfirm.getState().options).toBeNull();
    expect(exitVoiceRoom).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      "你正在当前房间接待，请先结束当前接待后再参与活动",
      expect.anything(),
    );
  });

  it("exit 后仍在原房：返回 false 并 Toast", async () => {
    mocks.joinedRoom = {
      id: "old-room",
      roomVersion: "1",
      creatorUserId: "other",
    };
    mocks.joinedRoomAfterExit = {
      id: "old-room",
      roomVersion: "1",
      creatorUserId: "other",
    };

    const flow = leaveCurrentRoomIfNeeded("token");
    await waitForConfirmDialog();
    useAppConfirm.getState().settle(true);

    await expect(flow).resolves.toBe(false);
    expect(Toast.show).toHaveBeenCalledWith(
      "暂时无法退出当前语聊房，请稍后重试",
      expect.anything(),
    );
  });
});
