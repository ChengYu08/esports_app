import { beforeEach, describe, expect, it, vi } from "vitest";
import { cancelNoGrabRoomShare, cancelNoGrabRoomShareOutsideChannel, cancelWaitingNoGrabRoomShare, enterNoGrabChannel, isNoGrabChannelDeparture, shareNoGrabRoomAfterJoined } from "./no-grab-room-share";

const mocks = vi.hoisted(() => ({
  auth: { accessToken: "token", user: { id: "buyer" } },
  active: { roomId: "room", roomVersion: "1" } as { roomId: string; roomVersion: string } | null,
  push: vi.fn(), api: vi.fn(), subscriptions: [] as ((next: unknown, previous: unknown) => void)[],
}));
vi.mock("@esports/auth", () => ({ useAuthStore: { getState: () => mocks.auth,
  subscribe: (listener: (next: unknown, previous: unknown) => void) => { mocks.subscriptions.push(listener); return () => {}; } } }));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("@/core/network/api-client", () => ({ apiClient: mocks.api }));
vi.mock("@/features/voice-room/voice-room-session", () => ({ useVoiceRoomSessionStore: { getState: () => ({ activeRoom: mocks.active }) } }));

const room = { id: "room", roomVersion: "1" };
function start() {
  enterNoGrabChannel("QM1", "club", room, "channel");
  return mocks.push.mock.calls.at(-1)![0].params.noGrabEntryId as string;
}
beforeEach(() => {
  mocks.push.mockClear(); mocks.api.mockReset(); mocks.api.mockResolvedValue({ code: "SUCCESS" });
  const previous = mocks.auth;
  mocks.auth = { accessToken: "token", user: { id: "buyer" } };
  mocks.subscriptions.forEach(listener => listener({ accessToken: null, user: null }, previous));
  mocks.active = { roomId: "room", roomVersion: "1" };
});

describe("引导专用派单分享", () => {
  it("普通进房、旧路由和重连没有意图时不调用接口", async () => {
    expect(await shareNoGrabRoomAfterJoined("ordinary-entry", room)).toBe(false);
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("点击只导航，目标房间成功后才发送，重复回调保持单次", async () => {
    const id = start();
    expect(mocks.api).not.toHaveBeenCalled();
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(true);
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(mocks.api.mock.calls[0][1].body.action).toEqual({ requestNo: "QM1", roomId: "room" });
  });
  it("取消后下一次普通进房不补发", async () => {
    const id = start(); cancelWaitingNoGrabRoomShare(id);
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("目标页未挂载即离开时回收意图，返回旧链接也不补发", async () => {
    const id = start();
    cancelNoGrabRoomShareOutsideChannel("/club/channel-lobby");
    cancelNoGrabRoomShareOutsideChannel("/message");
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("进入不同房间会销毁意图，回到原房间也不误发", async () => {
    const id = start();
    expect(await shareNoGrabRoomAfterJoined(id, { ...room, id: "other" })).toBe(false);
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("同一房间重新开启后分享不受旧版本参数影响", async () => {
    const id = start(); mocks.active = { roomId: "room", roomVersion: "2" };
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(true);
    expect(mocks.api.mock.calls[0][1].body.action).toEqual({ requestNo: "QM1", roomId: "room" });
  });
  it("发送中的重复回调不并发调用", async () => {
    let resolve!: (value: unknown) => void;
    mocks.api.mockImplementation(() => new Promise(value => { resolve = value; }));
    const id = start(), first = shareNoGrabRoomAfterJoined(id, room);
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    resolve({ code: "SUCCESS" }); await first;
    expect(mocks.api).toHaveBeenCalledTimes(1);
  });
  it("明确失败保留手动重试，普通回调不会自动重发", async () => {
    mocks.api.mockResolvedValueOnce({ code: "FAIL", info: "发送失败" });
    const id = start();
    await expect(shareNoGrabRoomAfterJoined(id, room)).rejects.toThrow("发送失败");
    cancelWaitingNoGrabRoomShare(id);
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(await shareNoGrabRoomAfterJoined(id, room, true)).toBe(true);
    expect(mocks.api).toHaveBeenCalledTimes(2);
  });
  it("切账号后旧意图不能在新账号发送", async () => {
    const id = start(), previous = mocks.auth;
    mocks.auth = { accessToken: "new-token", user: { id: "other-buyer" } };
    mocks.subscriptions.forEach(listener => listener(mocks.auth, previous));
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("显式离开引导流程后不恢复；已进入频道的标识独立于发送意图", async () => {
    const id = start(); cancelNoGrabRoomShare(id);
    expect(await shareNoGrabRoomAfterJoined(id, room)).toBe(false);
    expect(isNoGrabChannelDeparture("QM1")).toBe(true);
  });
});
