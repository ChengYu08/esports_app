import React, { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useChannelReception } from "./use-channel-reception";

const mocks = vi.hoisted(() => ({
  memberListener: undefined as undefined | ((id: string, actions: { userId?: string; actionType?: number }[]) => void),
  entriesListener: undefined as undefined | ((id: string) => void),
  receptionState: vi.fn(async () => ({ receptionPresent: true, calling: false, canCall: false, remainingCooldownMillis: 0, callId: null })),
}));

vi.mock("@/features/message/rongcloud-im", () => ({
  subscribeRongChatRoomEntries: (listener: typeof mocks.entriesListener) => { mocks.entriesListener = listener; return () => { mocks.entriesListener = undefined; }; },
}));
vi.mock("@/features/voice-room/voice-room-rongcloud", () => ({
  subscribeVoiceChatMembers: (listener: typeof mocks.memberListener) => { mocks.memberListener = listener; return () => { mocks.memberListener = undefined; }; },
}));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("./api/channel.api", () => ({ channelRoomApi: { receptionState: mocks.receptionState, callReception: vi.fn() } }));

type Member = { userId: string; roleCode?: string };
let result: ReturnType<typeof useChannelReception>;
function Harness({ members, roomId = "1" }: { members: Member[]; roomId?: string }) {
  const reception = useChannelReception({ roomId, roomVersion: "1", rongChatroomId: `room-${roomId}`, token: "token", members });
  useEffect(() => { result = reception; }, [reception]);
  return null;
}

describe("频道呼叫接待本地兜底", () => {
  let renderer: ReactTestRenderer;
  afterEach(async () => {
    await act(async () => { renderer?.unmount(); });
    vi.clearAllMocks();
  });

  it("最后一位接待离开时立即显示，过期的服务端响应不能再次隐藏", async () => {
    const members = [{ userId: "1" }, { userId: "2", roleCode: "CLUB_SERVICE" }];
    await act(async () => { renderer = create(<Harness members={members} />); });
    expect(result.visible).toBe(false);
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "2", actionType: 2 }]); });
    expect(result.visible).toBe(true);
    expect(result.canCall).toBe(true);
    await act(async () => { mocks.entriesListener?.("room-1"); });
    expect(result.visible).toBe(true);
    await act(async () => { renderer.update(<Harness members={[...members]} />); });
    expect(result.visible).toBe(true);
  });

  it("仍有接待时隐藏，新接待进入后隐藏，切房不沿用旧房结果", async () => {
    const members = [{ userId: "1" }, { userId: "2", roleCode: "CLUB_SERVICE" }, { userId: "3", roleCode: "CLUB_SERVICE" }];
    await act(async () => { renderer = create(<Harness members={members} />); });
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "2", actionType: 2 }]); });
    expect(result.visible).toBe(false);
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "3", actionType: 2 }]); });
    expect(result.visible).toBe(true);
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "2", actionType: 1 }]); });
    expect(result.visible).toBe(false);
    await act(async () => { renderer.update(<Harness roomId="2" members={[]} />); });
    expect(result.visible).toBe(false);
  });

  it("新成员身份尚未取得时等待成员资料，再重新判断", async () => {
    const members = [{ userId: "1" }, { userId: "2", roleCode: "CLUB_SERVICE" }];
    await act(async () => { renderer = create(<Harness members={members} />); });
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "2", actionType: 2 }]); });
    expect(result.visible).toBe(true);
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "3", actionType: 1 }]); });
    expect(result.visible).toBe(false);
    await act(async () => { renderer.update(<Harness members={[{ userId: "1" }, { userId: "3" }]} />); });
    expect(result.visible).toBe(true);
  });

  it("成员列表尚未加载时不把空列表当作没有接待", async () => {
    await act(async () => { renderer = create(<Harness members={[]} />); });
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "2", actionType: 2 }]); });
    expect(result.visible).toBe(false);
    await act(async () => { renderer.update(<Harness members={[{ userId: "1" }]} />); });
    expect(result.visible).toBe(true);
  });

  it("未确认的历史进入事件不会阻挡接待离开后的按钮", async () => {
    const members = [{ userId: "1" }, { userId: "2", roleCode: "CLUB_SERVICE" }];
    await act(async () => { renderer = create(<Harness members={members} />); });
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "3", actionType: 1 }]); });
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "2", actionType: 2 }]); });
    expect(result.visible).toBe(true);
  });

  it("漏掉退出和重进事件时通过成员名单对账", async () => {
    const members = [{ userId: "1" }, { userId: "2", roleCode: "CLUB_SERVICE" }];
    await act(async () => { renderer = create(<Harness members={members} />); });
    await act(async () => { renderer.update(<Harness members={[{ userId: "1" }]} />); });
    expect(result.visible).toBe(true);
    await act(async () => { renderer.update(<Harness members={members} />); });
    expect(result.visible).toBe(false);
  });

  it("收到退出后名单确认离开，再漏掉重进事件时恢复接待状态", async () => {
    const members = [{ userId: "1" }, { userId: "2", roleCode: "CLUB_SERVICE" }];
    await act(async () => { renderer = create(<Harness members={members} />); });
    await act(async () => { mocks.memberListener?.("room-1", [{ userId: "2", actionType: 2 }]); });
    await act(async () => { renderer.update(<Harness members={[{ userId: "1" }]} />); });
    expect(result.visible).toBe(true);
    await act(async () => { renderer.update(<Harness members={members} />); });
    expect(result.visible).toBe(false);
  });
});
