import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

import { createSvgaGiftDocument } from "./svga-gift-document";

it("预解析不自动播放，批次切换复用素材并带 ID 上报首帧和完成", () => {
  const events: { type: string; id?: string }[] = [];
  let onFrame: () => void;
  let onFinished: () => void;
  const start = vi.fn(() => onFrame());
  const stop = vi.fn();
  const setVideo = vi.fn();
  const parse = vi.fn((_url: string, ready: (video: object) => void) => ready({}));
  const window = {
    ReactNativeWebView: { postMessage: (data: string) => events.push(JSON.parse(data)) },
    __giftPlayback: undefined as undefined | { play: (id: string) => void; stop: () => void },
  };
  class Player {
    setContentMode() {}
    setVideoItem = setVideo;
    clear() {}
    onFrame(callback: () => void) { onFrame = callback; }
    onFinished(callback: () => void) { onFinished = callback; }
    startAnimation = start;
    stopAnimation = stop;
  }
  class Parser { load = parse; }
  const html = createSvgaGiftDocument("c3ZnYQ==");
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)?.[1];
  expect(script).toBeDefined();
  runInNewContext(script!, { window, SVGA: { Player, Parser } });
  expect(events).toEqual([{ type: "ready" }]);
  expect(start).not.toHaveBeenCalled();
  for (const id of ["order-a", "order-a:round:1", "order-b"]) {
    window.__giftPlayback!.play(id);
    onFrame!();
    onFinished!();
    expect(events.slice(-2)).toEqual([{ type: "started", id }, { type: "finished", id }]);
  }
  expect(parse).toHaveBeenCalledOnce();
  expect(setVideo).toHaveBeenCalledOnce();
  expect(start).toHaveBeenCalledTimes(3);
  window.__giftPlayback!.stop();
  const count = events.length;
  onFrame!();
  onFinished!();
  expect(events).toHaveLength(count);
  expect(stop).toHaveBeenLastCalledWith(true);
});

describe("素材协议", () => {
  it("解析失败返回不可用，由原生侧启用降级", () => {
    const report = vi.fn();
    const html = createSvgaGiftDocument("invalid");
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)![1];
    runInNewContext(script, { window: { ReactNativeWebView: { postMessage: report } }, SVGA: {} });
    expect(report).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ type: "unavailable" }));
  });
});
