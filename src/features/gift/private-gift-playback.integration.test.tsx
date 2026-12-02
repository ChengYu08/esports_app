import { useLayoutEffect, type ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ManagedGiftMessage } from "@/features/message/message-state";
import { GiftAnimation } from "./components/GiftAnimation";
import { usePrivateGiftPlayback } from "./use-private-gift-playback";

const { takeVisibleGifts, load, inject } = vi.hoisted(() => ({
  takeVisibleGifts: vi.fn(() => [] as ManagedGiftMessage[]),
  load: vi.fn(async () => ({ html: "cached-gift" })),
  inject: vi.fn(),
}));
vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("@/features/message/message-store", () => ({
  messageStore: { getState: () => ({ takeVisibleGifts }) },
  useMessageStore: () => [],
}));
vi.mock("./svga-gift-cache", () => ({
  getCachedSvgaDocument: () => undefined,
  loadSvgaDocument: load, discardSvgaDocument: vi.fn(), prioritizeSvgaGift: vi.fn(),
}));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Platform: { OS: "ios" },
  StyleSheet: { absoluteFill: {}, create: <T,>(value: T) => value },
  Animated: {},
}));
vi.mock("react-native-webview", () => ({ WebView: "WebView" }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("@fluentui/react-native-icons", () => ({ GiftRegular: "GiftIcon" }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const WebView = "WebView" as ElementType;
let renderer: ReactTestRenderer | undefined;
let playback: ReturnType<typeof usePrivateGiftPlayback>;

function Scenario() {
  const value = usePrivateGiftPlayback({ userId: "1", conversationId: "2", canPlay: true });
  useLayoutEffect(() => { playback = value; }, [value]);
  return value.playingGift
    ? <GiftAnimation gift={value.playingGift} playbackId={value.playbackId} onFinished={value.finish} />
    : null;
}

function gift(id: string, quantity: number, isMine = false): ManagedGiftMessage {
  return {
    id, kind: "gift", quantity, isMine, senderName: "发送者", receiverName: "收礼人",
    giftName: "测试礼物", time: "", sentAt: 1000, status: "sent", mobileAnimationUrl: "https://test/gift.svga",
  };
}

async function message(type: string, id?: string) {
  await act(async () => {
    renderer!.root.findByType(WebView).props.onMessage({ nativeEvent: { data: JSON.stringify({ type, id }) } });
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  takeVisibleGifts.mockReset().mockReturnValue([]);
  load.mockClear();
  inject.mockClear();
  await act(async () => {
    renderer = create(<Scenario />, { createNodeMock: () => ({ injectJavaScript: inject }) });
  });
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.useRealTimers();
});

it.each([false, true])("私聊 isMine=%s 的一笔三份礼物由真实舞台衔接三轮播放", async (isMine) => {
  const item = gift("order", 3, isMine);
  if (isMine) {
    await act(async () => { playback.play(item); });
  } else {
    takeVisibleGifts.mockReturnValueOnce([item]);
    await act(async () => { playback.updateViewableGifts([item.id]); });
  }
  await message("ready");
  const player = renderer!.root.findByType(WebView);
  const rounds = new Set<string>();
  for (let round = 0; round < 3; round += 1) {
    expect(playback.playingGift).toBe(item);
    expect(renderer!.root.findByType(WebView)).toBe(player);
    const id = playback.playbackId!;
    rounds.add(id);
    expect(inject).toHaveBeenLastCalledWith(`window.__giftPlayback?.play(${JSON.stringify(id)}); true;`);
    await message("started", id);
    await message("finished", id);
  }
  expect(rounds.size).toBe(3);
  expect(playback.playingGift).toBeUndefined();
  expect(load).toHaveBeenCalledOnce();
});

it("私聊相同素材多笔收礼按各自份数播完，旧回调与列表重扫不吞掉下一轮", async () => {
  const first = gift("first", 3);
  const second = gift("second", 2);
  takeVisibleGifts.mockReturnValueOnce([first, second]);
  await act(async () => { playback.updateViewableGifts([first.id, second.id]); });
  await message("ready");
  for (const item of [first, first, first, second, second]) {
    expect(playback.playingGift).toBe(item);
    const id = playback.playbackId;
    const lateMessage = renderer!.root.findByType(WebView).props.onMessage;
    await message("started", id);
    await message("finished", id);
    await act(async () => {
      lateMessage({ nativeEvent: { data: JSON.stringify({ type: "finished", id }) } });
      playback.updateViewableGifts([first.id, second.id]);
    });
  }
  expect(playback.playingGift).toBeUndefined();
  expect(load).toHaveBeenCalledOnce();
});
