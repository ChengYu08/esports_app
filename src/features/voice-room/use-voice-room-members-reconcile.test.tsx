import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import type { VoiceRoomMember } from "./voice-room.types";

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  appChange: undefined as undefined | ((state: string) => void),
  listener: undefined as undefined | ((id: string, actions: { userId?: string; actionType?: number }[]) => void),
}));
vi.mock("react-native", () => ({ AppState: { addEventListener: (_event: string, listener: typeof mocks.appChange) => { mocks.appChange = listener; return { remove() {} }; } } }));
vi.mock("./voice-room.api", () => ({ voiceRoomApi: { getRoomMembers: mocks.load } }));
vi.mock("./voice-room-rongcloud", () => ({
  subscribeVoiceChatConnection: () => () => {},
  subscribeVoiceChatMembers: (listener: typeof mocks.listener) => { mocks.listener = listener; return () => { mocks.listener = undefined; }; },
}));
const { useVoiceRoomMembersReconcile } = await import("./use-voice-room-members-reconcile");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
afterEach(async () => { await act(async () => renderer?.unmount()); vi.useRealTimers(); mocks.load.mockReset(); });

it("个人房定期对账重放请求期间的离房与重新入房事件", async () => {
  vi.useFakeTimers();
  const roomRef = { current: { roomVersion: "1", rongChatroomId: "pz_1_1" } };
  const currentUser = { id: "1" }, kickedRef = { current: false }, hydrateMemberProfiles = vi.fn();
  let members: VoiceRoomMember[] = [];
  let finish!: (value: unknown) => void;
  mocks.load.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  function Component() {
    const [items, setMembers] = useState<VoiceRoomMember[]>([{ userId: "2", nickname: "成员" }]);
    members = items;
    useVoiceRoomMembersReconcile({ roomId: "1", accessToken: "token", roomRef, currentUser, kickedRef, hydrateMemberProfiles, setMembers });
    return null;
  }
  await act(async () => { renderer = create(<Component />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  mocks.listener!("pz_1_1", [{ userId: "2", actionType: 2 }, { userId: "3", actionType: 1 }]);
  await act(async () => { finish({ roomVersion: "1", members: [{ userId: "2", nickname: "成员" }] }); });
  expect(members.map(member => member.userId)).toEqual(["1", "3", "invite"]);
});

it("个人房对账结果返回前切账号，旧请求不覆盖新账号列表", async () => {
  vi.useFakeTimers();
  const roomRef = { current: { roomVersion: "1", rongChatroomId: "pz_1_1" } };
  const currentUser = { id: "1" }, kickedRef = { current: false }, hydrateMemberProfiles = vi.fn();
  const setMembers = vi.fn();
  let finish!: (value: unknown) => void;
  mocks.load.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  function Component({ token }: { token: string }) {
    useVoiceRoomMembersReconcile({ roomId: "1", accessToken: token, roomRef, currentUser, kickedRef, hydrateMemberProfiles, setMembers });
    return null;
  }
  await act(async () => { renderer = create(<Component token="old" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  await act(async () => { renderer!.update(<Component token="new" />); });
  await act(async () => { finish({ roomVersion: "1", members: [{ userId: "2" }] }); });
  expect(setMembers).not.toHaveBeenCalled();
  expect(hydrateMemberProfiles).not.toHaveBeenCalled();
});


it("同一房间重建后不把旧实例的离房事件应用到新实例", async () => {
  vi.useFakeTimers();
  const roomRef = { current: { roomVersion: "1", rongChatroomId: "pz_1_1" } };
  const currentUser = { id: "1" }, kickedRef = { current: false }, hydrateMemberProfiles = vi.fn();
  let members: VoiceRoomMember[] = [];
  mocks.load.mockImplementation(async () => ({ roomVersion: roomRef.current.roomVersion, members: [{ userId: "2", nickname: "成员" }] }));
  function Component() {
    const [items, setMembers] = useState<VoiceRoomMember[]>([]);
    members = items;
    useVoiceRoomMembersReconcile({ roomId: "1", accessToken: "token", roomRef, currentUser, kickedRef, hydrateMemberProfiles, setMembers });
    return null;
  }
  await act(async () => { renderer = create(<Component />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(34_000); });
  mocks.listener!("pz_1_1", [{ userId: "2", actionType: 2 }]);
  roomRef.current = { roomVersion: "2", rongChatroomId: "pz_1_2" };
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); mocks.appChange!("active"); });
  expect(mocks.load).toHaveBeenCalledTimes(2);
  expect(members.some(member => member.userId === "2")).toBe(true);
});
