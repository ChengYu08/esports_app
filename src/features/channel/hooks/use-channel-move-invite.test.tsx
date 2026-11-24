import React from "react";
import { act, create } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { useChannelMoveInvite } from "./use-channel-move-invite";

const mocks = vi.hoisted(() => ({ listener: null as null | ((command: any) => void), claim: vi.fn(), complete: vi.fn(async () => {}), auth: { accessToken: "access", user: { id: "1" } } }));
vi.mock("@esports/auth", () => ({ useAuthStore: Object.assign((select: (value: any) => unknown) => select(mocks.auth), { getState: () => mocks.auth }) }));
vi.mock("@/features/message/rongcloud-im", () => ({ subscribeRongCommands: (fn: typeof mocks.listener) => { mocks.listener = fn; return () => {}; } }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("../api/channel.api", () => ({ channelRoomApi: { claimMove: mocks.claim, completeMove: mocks.complete } }));

describe("频道直接拉人", () => {
  it("有效的直接拉人命令领取凭证并发起切房", async () => {
    mocks.claim.mockClear();
    mocks.claim.mockResolvedValue({});
    const switchRoom = vi.fn().mockResolvedValue(true);
    function Component() { useChannelMoveInvite({ room: { id: "10", roomVersion: "1" } as any, switchRoom }); return null; }
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(<Component />); });
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE", data: { move: { userId: "1", fromRoomId: "10", fromRoomVersion: "1", roomId: "11", roomVersion: "1", token: "move", expiresAt: Date.now() + 30000 } } }); });
    expect(mocks.claim).toHaveBeenCalledWith("access", "move");
    expect(switchRoom).toHaveBeenCalledWith({ id: "11", roomVersion: "1" }, undefined, "move");
    await act(async () => { renderer!.unmount(); });
  });
  it("过期或原房不匹配的命令不会切房，邀请命令不会自动切房", async () => {
    mocks.claim.mockClear();
    const switchRoom = vi.fn();
    function Component() { useChannelMoveInvite({ room: { id: "10", roomVersion: "1" } as any, switchRoom }); return null; }
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(<Component />); });
    const move = { userId: "1", fromRoomId: "10", fromRoomVersion: "1", roomId: "11", roomVersion: "1", token: "invalid", expiresAt: Date.now() - 1 };
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE", data: { move } }); });
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE", data: { move: { ...move, token: "wrong", fromRoomId: "12", expiresAt: Date.now() + 30000 } } }); });
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE_INVITATION", data: { move: { ...move, token: "invite", invitation: true, expiresAt: Date.now() + 30000 } } }); });
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(switchRoom).not.toHaveBeenCalled();
    await act(async () => { renderer!.unmount(); });
  });
  it("账号切换后不能使用旧账号的移动凭证切房", async () => {
    let resolveClaim!: () => void;
    mocks.claim.mockImplementationOnce(() => new Promise<void>((resolve) => { resolveClaim = resolve; }));
    const switchRoom = vi.fn();
    function Component() { useChannelMoveInvite({ room: { id: "10", roomVersion: "1" } as any, switchRoom }); return null; }
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(<Component />); });
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE", data: { move: { userId: "1", fromRoomId: "10", fromRoomVersion: "1", roomId: "11", roomVersion: "1", token: "move2", expiresAt: Date.now() + 30000 } } }); });
    mocks.auth = { accessToken: "other", user: { id: "2" } };
    await act(async () => { resolveClaim(); });
    expect(switchRoom).not.toHaveBeenCalled();
    mocks.auth = { accessToken: "access", user: { id: "1" } };
    await act(async () => { renderer!.unmount(); });
  });
  it("进入目标房后回报成功", async () => {
    vi.useFakeTimers();
    mocks.claim.mockResolvedValue({});
    mocks.complete.mockReset().mockResolvedValue(undefined);
    const switchRoom = vi.fn().mockResolvedValue(true);
    function Component({ id }: { id: string }) { useChannelMoveInvite({ room: { id, roomVersion: "1" } as any, switchRoom }); return null; }
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(<Component id="10" />); });
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE", data: { move: { userId: "1", fromRoomId: "10", fromRoomVersion: "1", roomId: "11", roomVersion: "1", token: "success", expiresAt: Date.now() + 30000 } } }); });
    await act(async () => { renderer!.update(<Component id="11" />); });
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(mocks.complete).toHaveBeenCalledWith("access", "success", true);
    await act(async () => { renderer!.unmount(); });
    vi.useRealTimers();
  });
  it("目标房未进入且超时后回报失败", async () => {
    vi.useFakeTimers();
    mocks.claim.mockResolvedValue({});
    mocks.complete.mockReset().mockResolvedValue(undefined);
    const switchRoom = vi.fn().mockResolvedValue(true);
    function Component() { useChannelMoveInvite({ room: { id: "10", roomVersion: "1" } as any, switchRoom }); return null; }
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(<Component />); });
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE", data: { move: { userId: "1", fromRoomId: "10", fromRoomVersion: "1", roomId: "11", roomVersion: "1", token: "timeout", expiresAt: Date.now() + 60000 } } }); });
    await act(async () => { vi.advanceTimersByTime(31000); });
    expect(mocks.complete).toHaveBeenCalledWith("access", "timeout", false);
    await act(async () => { renderer!.unmount(); });
    vi.useRealTimers();
  });
  it("页面卸载时回报尚未完成的移动失败", async () => {
    mocks.claim.mockResolvedValue({});
    mocks.complete.mockReset().mockResolvedValue(undefined);
    const switchRoom = vi.fn().mockResolvedValue(true);
    function Component() { useChannelMoveInvite({ room: { id: "10", roomVersion: "1" } as any, switchRoom }); return null; }
    let renderer: ReturnType<typeof create>;
    await act(async () => { renderer = create(<Component />); });
    await act(async () => { mocks.listener?.({ name: "CHANNEL_ROOM_MOVE", data: { move: { userId: "1", fromRoomId: "10", fromRoomVersion: "1", roomId: "11", roomVersion: "1", token: "unmount", expiresAt: Date.now() + 30000 } } }); });
    await act(async () => { renderer!.unmount(); });
    expect(mocks.complete).toHaveBeenCalledWith("access", "unmount", false);
  });
});
