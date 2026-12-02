import { useLayoutEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ManagedGiftMessage } from "@/features/message/message-state";

import { usePrivateGiftPlayback } from "./use-private-gift-playback";

const { takeVisibleGifts } = vi.hoisted(() => ({ takeVisibleGifts: vi.fn() }));
vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("@/features/message/message-store", () => ({
  messageStore: { getState: () => ({ takeVisibleGifts }) },
  useMessageStore: () => [],
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Options = Parameters<typeof usePrivateGiftPlayback>[0];
const conversation: Options = { userId: "1", conversationId: "2", canPlay: true };
let renderer: ReactTestRenderer | undefined;
let playback: ReturnType<typeof usePrivateGiftPlayback>;

function Scenario(options: Options) {
  const value = usePrivateGiftPlayback(options);
  useLayoutEffect(() => { playback = value; }, [value]);
  return null;
}

function gift(id: string, quantity: number, isMine = false): ManagedGiftMessage {
  return {
    id, kind: "gift", quantity, isMine, senderName: "发送者", receiverName: "收礼人",
    giftName: "测试礼物", time: "", sentAt: 1000, status: "sent", mobileAnimationUrl: "https://test/gift.svga",
  };
}

beforeEach(async () => {
  takeVisibleGifts.mockReset();
  await act(async () => { renderer = create(<Scenario {...conversation} />); });
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
});

it("私聊收礼按每笔数量逐份播放，再处理下一条礼物消息", async () => {
  const first = gift("order-a", 3);
  const second = gift("order-b", 1);
  takeVisibleGifts.mockReturnValueOnce([first, second]);
  await act(async () => { playback.updateViewableGifts([first.id, second.id]); });
  expect(takeVisibleGifts).toHaveBeenCalledExactlyOnceWith("2", new Set([first.id, second.id]));

  const roundIds = new Set<string>();
  for (let round = 0; round < first.quantity; round += 1) {
    expect(playback.playingGift).toBe(first);
    expect(playback.playbackId).toBeDefined();
    roundIds.add(playback.playbackId!);
    const finish = playback.finish;
    await act(async () => { finish(); });
    await act(async () => { finish(); });
  }
  expect(roundIds.size).toBe(3);
  expect(playback.playingGift).toBe(second);
  await act(async () => { playback.finish(); });
  expect(playback.playingGift).toBeUndefined();
});

it("本机送礼不会覆盖正在播放的收礼，所有轮次播完才开始下一笔", async () => {
  const incoming = gift("received", 3);
  const outgoing = gift("sent", 3, true);
  const next = gift("next", 1);
  takeVisibleGifts.mockReturnValueOnce([incoming]).mockReturnValueOnce([next]);
  await act(async () => { playback.updateViewableGifts([incoming.id]); });
  await act(async () => { playback.play(outgoing); });
  await act(async () => { playback.updateViewableGifts([next.id]); });

  expect(playback.playingGift).toBe(incoming);
  for (let index = 0; index < 3; index += 1) {
    expect(playback.playingGift).toBe(incoming);
    await act(async () => { playback.finish(); });
  }
  for (let index = 0; index < outgoing.quantity; index += 1) {
    expect(playback.playingGift).toBe(outgoing);
    await act(async () => { playback.finish(); });
  }
  expect(playback.playingGift).toBe(next);
});

it("没配置动效的私聊礼物不入播放队列，也不阻塞后续动效", async () => {
  const staticGift = { ...gift("static", 177), mobileAnimationUrl: undefined };
  const animated = gift("animated", 1);
  takeVisibleGifts.mockReturnValueOnce([staticGift, animated]);
  await act(async () => { playback.updateViewableGifts([staticGift.id, animated.id]); });
  expect(playback.playingGift).toBe(animated);
  await act(async () => { playback.play({ ...staticGift, isMine: true }); });
  await act(async () => { playback.finish(); });
  expect(playback.playingGift).toBeUndefined();
});

it("回到原会话保留未播轮次，切换会话不会继续播旧会话", async () => {
  const incoming = gift("received", 3);
  takeVisibleGifts.mockReturnValueOnce([incoming]);
  await act(async () => { playback.updateViewableGifts([incoming.id]); });
  await act(async () => { playback.finish(); });
  const pausedId = playback.playbackId;
  await act(async () => { renderer!.update(<Scenario {...conversation} canPlay={false} />); });
  expect(playback.playingGift).toBeUndefined();
  await act(async () => { renderer!.update(<Scenario {...conversation} />); });
  expect(playback.playbackId).toBe(pausedId);
  await act(async () => { renderer!.update(<Scenario {...conversation} conversationId="3" />); });
  expect(playback.playingGift).toBeUndefined();
});
