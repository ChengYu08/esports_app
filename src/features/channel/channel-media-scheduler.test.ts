import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChannelMediaScheduler, type ChannelMediaIntent } from "./channel-media-scheduler";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** 推进到已排队的微任务全部执行完 */
const flush = () => vi.advanceTimersByTimeAsync(0);

describe("频道媒体调度", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("失败后按 2/5/10/20/30 秒退避且封顶，同一时刻只有一个重试", async () => {
    const run = vi.fn(async () => {
      throw new Error("网络异常");
    });
    const scheduler = createChannelMediaScheduler({ run });
    scheduler.request();
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    const delays = [2000, 5000, 10000, 20000, 30000, 30000];
    for (const [index, delay] of delays.entries()) {
      expect(scheduler.getState().retryScheduled).toBe(true);
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(run).toHaveBeenCalledTimes(index + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(run).toHaveBeenCalledTimes(index + 2);
    }
  });

  it("成功后重置退避，下一次失败重新从 2 秒开始", async () => {
    const run = vi.fn<(intent: ChannelMediaIntent) => Promise<void>>()
      .mockRejectedValueOnce(new Error("网络异常"))
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("再次失败"));
    const scheduler = createChannelMediaScheduler({ run });
    scheduler.request();
    await flush();
    await vi.advanceTimersByTimeAsync(2000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(scheduler.getState()).toEqual({ running: false, retryScheduled: false, retryIndex: 0 });
    scheduler.request();
    await flush();
    await vi.advanceTimersByTimeAsync(2000);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("执行期间到达的复查意图留到下一轮，同一时刻只有一个任务", async () => {
    const first = deferred();
    const run = vi.fn<(intent: ChannelMediaIntent) => Promise<void>>(async () => {
      if (run.mock.calls.length === 1) {
        await first.promise;
      }
    });
    const scheduler = createChannelMediaScheduler({ run });
    const task = scheduler.request();
    await flush();
    expect(scheduler.request({ inspect: true })).toBe(task);
    expect(scheduler.getState().running).toBe(true);
    first.resolve();
    await task;
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[1][0]).toEqual({ renew: false, inspect: true, openMic: false });
    expect(scheduler.getState().running).toBe(false);
  });

  it("执行期间的普通请求并入当前任务，不额外再跑一轮", async () => {
    const first = deferred();
    const run = vi.fn(async () => {
      await first.promise;
    });
    const scheduler = createChannelMediaScheduler({ run });
    const task = scheduler.request();
    await flush();
    expect(scheduler.request()).toBe(task);
    first.resolve();
    await task;
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("失败的意图保留到重试，成功后才清除", async () => {
    const run = vi.fn<(intent: ChannelMediaIntent) => Promise<void>>()
      .mockRejectedValueOnce(new Error("准入暂不可用"))
      .mockResolvedValueOnce(undefined);
    const scheduler = createChannelMediaScheduler({ run });
    scheduler.request({ renew: true });
    await flush();
    expect(run.mock.calls[0][0]).toEqual({ renew: true, inspect: false, openMic: false });
    await vi.advanceTimersByTimeAsync(2000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[1][0]).toEqual({ renew: true, inspect: false, openMic: false });
    scheduler.request();
    await flush();
    expect(run.mock.calls[2][0]).toEqual({ renew: false, inspect: false, openMic: false });
  });

  it("执行期间到达的开麦意图留到下一轮，且只在那一轮生效", async () => {
    const first = deferred();
    const run = vi.fn<(intent: ChannelMediaIntent) => Promise<void>>(async () => {
      if (run.mock.calls.length === 1) {
        await first.promise;
      }
    });
    const scheduler = createChannelMediaScheduler({ run });
    const task = scheduler.request();
    await flush();
    // 不能在这里 await：它返回的是被 first 阻塞的同一个任务
    const merged = scheduler.request({ openMic: true });
    first.resolve();
    await task;
    await merged;
    expect(run.mock.calls[1][0]).toEqual({ renew: false, inspect: false, openMic: true });
    scheduler.request();
    await flush();
    expect(run.mock.calls[2][0]).toEqual({ renew: false, inspect: false, openMic: false });
  });

  it("退避期间后台巡检不抢占，明确事件立即检查", async () => {
    const run = vi.fn<(intent: ChannelMediaIntent) => Promise<void>>()
      .mockRejectedValueOnce(new Error("网络异常"))
      .mockResolvedValueOnce(undefined);
    const scheduler = createChannelMediaScheduler({ run });
    scheduler.request();
    await flush();
    await scheduler.request({}, true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(1);
    await scheduler.request({ renew: true });
    expect(run).toHaveBeenCalledTimes(2);
    expect(scheduler.getState().retryScheduled).toBe(false);
  });

  it("停止后清掉重试并忽略新请求，进行中的任务结束后不再继续", async () => {
    const first = deferred();
    const run = vi.fn(async () => {
      if (run.mock.calls.length === 1) {
        await first.promise;
        throw new Error("失败");
      }
    });
    const scheduler = createChannelMediaScheduler({ run });
    const task = scheduler.request();
    await flush();
    scheduler.request({ inspect: true });
    scheduler.stop();
    first.resolve();
    await task;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(1);
    await scheduler.request({ renew: true });
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    expect(scheduler.getState()).toEqual({ running: false, retryScheduled: false, retryIndex: 0 });
  });
});
