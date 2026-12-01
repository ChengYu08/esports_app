import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createChannelEntryEffects, type ChannelEntryEffect } from "./channel-entry-effects";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("按进房顺序完整播放，结束后间隔一秒", async () => {
  const show = vi.fn<(effect: ChannelEntryEffect | null) => void>();
  const effects = createChannelEntryEffects(async () => [
    { userId: "1", appearance: { entryEffect: { animationType: "SVGA", animationUrl: "one" } } },
    { userId: "2", appearance: { entryEffect: { animationType: "SVGA", animationUrl: "two" } } },
  ], show);
  effects.enqueue(["1", "2"]);
  await vi.advanceTimersByTimeAsync(0);
  const first = show.mock.lastCall?.[0];
  expect(first?.animationUrl).toBe("one");
  effects.loaded(first!.id);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(show.mock.lastCall?.[0]?.animationUrl).toBe("one");
  effects.finished(first!.id);
  expect(show.mock.lastCall?.[0]).toBeNull();
  await vi.advanceTimersByTimeAsync(999);
  expect(show).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(show.mock.lastCall?.[0]?.animationUrl).toBe("two");
  effects.dispose();
});

it("失败与销毁不会让旧动画阻塞或串房", async () => {
  const show = vi.fn<(effect: ChannelEntryEffect | null) => void>();
  const effects = createChannelEntryEffects(async () => [
    { userId: "1", appearance: { entryEffect: { animationType: "SVGA", animationUrl: "one" } } },
    { userId: "2", appearance: { entryEffect: { animationType: "SVGA", animationUrl: "two" } } },
  ], show);
  effects.enqueue(["1", "2"]);
  await vi.advanceTimersByTimeAsync(0);
  effects.failed(show.mock.lastCall![0]!.id);
  await vi.advanceTimersByTimeAsync(0);
  expect(show.mock.lastCall?.[0]?.animationUrl).toBe("two");
  effects.dispose();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(show).toHaveBeenCalledTimes(3);
});

it("请求返回顺序不同也按进房顺序播放，连续重进不会丢失", async () => {
  let resolveFirst!: (value: { userId: string; appearance: { entryEffect: { animationType: string; animationUrl: string } } }[]) => void;
  const firstRequest = new Promise<Parameters<typeof resolveFirst>[0]>((resolve) => { resolveFirst = resolve; });
  const member = { userId: "1", appearance: { entryEffect: { animationType: "SVGA", animationUrl: "one" } } };
  const load = vi.fn().mockReturnValueOnce(firstRequest).mockResolvedValue([member]);
  const show = vi.fn<(effect: ChannelEntryEffect | null) => void>();
  const effects = createChannelEntryEffects(load, show);
  effects.enqueue(["1"]);
  effects.enqueue(["1"]);
  await vi.advanceTimersByTimeAsync(0);
  expect(show).not.toHaveBeenCalled();
  resolveFirst([member]);
  await vi.advanceTimersByTimeAsync(0);
  const first = show.mock.lastCall![0]!;
  effects.finished(first.id);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(show.mock.lastCall?.[0]?.animationUrl).toBe("one");
  expect(show.mock.lastCall?.[0]?.id).not.toBe(first.id);
  effects.failed(first.id);
  expect(show.mock.lastCall?.[0]?.animationUrl).toBe("one");
  effects.dispose();
});
