import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGiftDownloadQueue } from "./svga-gift-download-queue";

type Task = {
  url: string; signal: AbortSignal; progress: (value: { bytesWritten: number; totalBytes: number }) => void;
  done: (value: string) => void; background: () => boolean;
};
let tasks: Task[];
let queue: ReturnType<typeof createGiftDownloadQueue<string>>;
const tick = () => vi.advanceTimersByTimeAsync(0);
beforeEach(() => {
  vi.useFakeTimers();
  tasks = [];
  queue = createGiftDownloadQueue((url, signal, progress, background) => new Promise<string>((done) => {
    tasks.push({ url, signal, progress, background, done });
  }));
});
afterEach(() => vi.useRealTimers());

describe("礼物下载优先级与取消", () => {
  it("后台串行，当前选择抢占后台，实际播放再抢占选择，随后恢复队列", async () => {
    const background = queue.request("a", { priority: "background", maxBytes: 20 });
    const second = queue.request("b", { priority: "background", maxBytes: 20 });
    expect(tasks.map(({ url }) => url)).toEqual(["a"]);
    const selected = queue.request("c", { priority: "selected" });
    await tick();
    expect(tasks[0].signal.aborted).toBe(true);
    const playing = queue.request("d");
    await tick();
    expect(tasks[1].signal.aborted).toBe(true);
    expect(tasks.map(({ url }) => url)).toEqual(["a", "c", "d"]);
    tasks[2].done("played");
    expect(await playing).toBe("played");
    await tick();
    tasks[3].done("selected");
    await selected;
    await tick();
    tasks[4].done("a");
    await background;
    await tick();
    tasks[5].done("b");
    await second;
    await tick();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("同素材从后台升级到播放复用请求，不受后台限额及后台订阅取消影响", async () => {
    const controller = new AbortController();
    const background = queue.request("a", { priority: "background", maxBytes: 5, signal: controller.signal });
    const playing = queue.request("a");
    expect(playing).toBe(background);
    controller.abort();
    tasks[0].progress({ bytesWritten: 10, totalBytes: 100 });
    expect(tasks[0].signal.aborted).toBe(false);
    expect(tasks[0].background()).toBe(false);
    tasks[0].done("ready");
    expect(await playing).toBe("ready");
    await tick();
  });

  it.each([100, -1])("已知/未知总长度 %i 超预算及时取消，抢占重试也累计已下载字节", async (totalBytes) => {
    const bytes = vi.fn();
    const request = queue.request("a", { priority: "background", maxBytes: 10, onBytes: bytes });
    const rejected = expect(request).rejects.toThrow("预算");
    tasks[0].progress({ bytesWritten: 11, totalBytes });
    await rejected;
    expect(tasks[0].signal.aborted).toBe(true);
    expect(bytes).toHaveBeenCalledWith(11);
    await tick();
  });

  it("被抢占时已耗流量不退还预算", async () => {
    const background = queue.request("a", { priority: "background", maxBytes: 10 });
    const rejected = expect(background).rejects.toThrow("预算");
    tasks[0].progress({ bytesWritten: 6, totalBytes: -1 });
    const selected = queue.request("b");
    await tick();
    tasks[1].done("b");
    await selected;
    await tick();
    tasks[2].progress({ bytesWritten: 5, totalBytes: -1 });
    await rejected;
    await tick();
  });

  it("取消移除排队和运行任务，晚到下载结果不能覆盖下一次请求", async () => {
    const first = new AbortController();
    const second = new AbortController();
    const a = expect(queue.request("a", { signal: first.signal })).rejects.toThrow("取消");
    const b = expect(queue.request("b", { signal: second.signal })).rejects.toThrow("取消");
    second.abort();
    first.abort();
    await Promise.all([a, b]);
    const retry = queue.request("a");
    await tick();
    tasks[0].done("stale");
    tasks[1].done("fresh");
    expect(await retry).toBe("fresh");
    await tick();
    expect(tasks.map(({ url }) => url)).toEqual(["a", "a"]);
  });
});
