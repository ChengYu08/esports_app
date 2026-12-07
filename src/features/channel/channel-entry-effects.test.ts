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

it("坐骑先占队列位置，查到素材或超时后解除等待", async () => {
  let resolve!: (members: { userId: string; appearance: { mount: { animationType: string; animationUrl: string } } }[]) => void;
  const load = () => new Promise<Parameters<typeof resolve>[0]>((next) => { resolve = next; });
  const mounts = vi.fn();
  const effects = createChannelEntryEffects(load, vi.fn(), mounts);
  effects.enqueue(["1"]);
  expect(mounts.mock.calls[0][0][0].pending).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  resolve([{ userId: "1", appearance: { mount: { animationType: "SVGA", animationUrl: "mount.svga" } } }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(mounts.mock.calls[1][0][0]).toMatchObject({ pending: false, animationUrl: "mount.svga" });
  effects.enqueue(["2"]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(mounts.mock.lastCall?.[0][0]).toMatchObject({ pending: false, animationUrl: undefined });
  effects.dispose();
});

it("进房特效和坐骑都传递 VAP 双文件配置", async () => {
  const animationUrl = JSON.stringify({ type: "VAP", vapcJsonUrl: "https://example.com/a.json", vapcMp4Url: "https://example.com/a.mp4" });
  const effect = { animationType: "VAP", animationUrl };
  const show = vi.fn();
  const mounts = vi.fn();
  const effects = createChannelEntryEffects(async () => [
    { userId: "1", appearance: { entryEffect: effect, mount: effect } },
  ], show, mounts);
  effects.enqueue(["1"]);
  await vi.advanceTimersByTimeAsync(0);
  expect(show).toHaveBeenCalledWith(expect.objectContaining(effect));
  expect(mounts.mock.lastCall?.[0][0]).toMatchObject({ ...effect, pending: false });
  effects.dispose();
});
