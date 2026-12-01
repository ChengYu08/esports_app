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
  const setProperty = vi.fn();
  const toggle = vi.fn();
  const setContentMode = vi.fn();
  const getElementById = vi.fn(() => ({ style: { setProperty }, classList: { toggle } }));
  const parse = vi.fn((_url: string, ready: (video: object) => void) => ready({ videoSize: { width: 375, height: 812 } }));
  const window = {
    ReactNativeWebView: { postMessage: (data: string) => events.push(JSON.parse(data)) },
    __giftPlayback: undefined as undefined | { play: (id: string) => void; stop: () => void; setPresentation: (fill: boolean) => void },
  };
  let checkPrepared!: () => void;
  const renderer = { _prepared: false };
  class Player {
    _renderer = renderer;
    setContentMode = setContentMode;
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
  expect(html).toContain("mask-composite: intersect");
  expect(html).toContain("transparent 0%, white 25%, white 75%, transparent 100%");
  expect(html).toContain("#stage.gift-fill");
  expect(html).toContain("--gift-mask-size: 100% 100%");
  expect(html).toContain("transparent 0%, white 6%, white 94%, transparent 100%");
  runInNewContext(script!, {
    window,
    document: { getElementById },
    SVGA: { Player, Parser },
    setTimeout(callback: () => void) { checkPrepared = callback; },
  });
  expect(events).toEqual([]);
  expect(getElementById).toHaveBeenCalledExactlyOnceWith("stage");
  expect(setProperty).toHaveBeenCalledExactlyOnceWith("--gift-aspect", String(375 / 812));
  renderer._prepared = true;
  checkPrepared();
  expect(events).toEqual([{ type: "ready" }]);
  expect(start).not.toHaveBeenCalled();
  window.__giftPlayback!.setPresentation(true);
  expect(toggle).toHaveBeenLastCalledWith("gift-fill", true);
  expect(setContentMode).toHaveBeenLastCalledWith("AspectFill");
  window.__giftPlayback!.setPresentation(false);
  expect(toggle).toHaveBeenLastCalledWith("gift-fill", false);
  expect(setContentMode).toHaveBeenLastCalledWith("AspectFit");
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
  it.each([
    { frames: 100, rate: 1 },
    { frames: 125, rate: 1 },
    { frames: 250, rate: 2 },
    { frames: 251, rate: 2.008 },
  ])("SVGA $frames 帧按 $rate 倍速播放，内嵌音轨保持同步", ({ frames, rate }) => {
    const play = vi.fn(async () => {});
    const pause = vi.fn();
    const audio = { preload: "", src: "", currentTime: 0, playbackRate: 1, play, pause };
    const Audio = vi.fn(function () { return audio; });
    const setVideoItem = vi.fn();
    let frame: (index: number) => void;
    let finished: () => void;
    class Player {
      _renderer = { _prepared: true };
      setContentMode() {}
      setVideoItem = setVideoItem;
      clear() {}
      onFrame(callback: typeof frame) { frame = callback; }
      onFinished(callback: typeof finished) { finished = callback; }
      startAnimation() {}
      stopAnimation() {}
    }
    class Parser {
      load(_source: string, ready: (video: object) => void) {
        ready({ FPS: 25, frames, images: { sound: "SUQzAAAA" }, audios: [
          { audioKey: "sound", startFrame: 3, endFrame: 20, startTime: 200 },
          { audioKey: "missing", startFrame: 0, endFrame: 20, startTime: 0 },
        ] });
      }
    }
    const window = {
      ReactNativeWebView: { postMessage: vi.fn() },
      __giftPlayback: undefined as undefined | { play: (id: string) => void; stop: () => void },
    };
    const html = createSvgaGiftDocument("c3ZnYQ==");
    expect(html).toContain("media-src data:");
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)![1];
    runInNewContext(script, { window, SVGA: { Player, Parser }, Audio });
    expect(setVideoItem).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ FPS: 25 * rate, frames }));
    expect(Audio).toHaveBeenCalledOnce();
    expect(audio.src).toBe("data:audio/mpeg;base64,SUQzAAAA");
    expect(play).not.toHaveBeenCalled();

    window.__giftPlayback!.play("first");
    frame!(2);
    expect(play).not.toHaveBeenCalled();
    frame!(5);
    frame!(6);
    expect(audio.playbackRate).toBeCloseTo(rate);
    expect(audio.currentTime).toBeCloseTo(0.28);
    expect(play).toHaveBeenCalledOnce();
    pause.mockClear();
    frame!(20);
    frame!(21);
    expect(pause).toHaveBeenCalledOnce();

    window.__giftPlayback!.play("second");
    frame!(3);
    expect(audio.currentTime).toBeCloseTo(0.2);
    expect(play).toHaveBeenCalledTimes(2);
    pause.mockClear();
    window.__giftPlayback!.stop();
    expect(pause).toHaveBeenCalledOnce();
    frame!(5);
    expect(play).toHaveBeenCalledTimes(2);

    window.__giftPlayback!.play("third");
    frame!(3);
    pause.mockClear();
    finished!();
    expect(pause).toHaveBeenCalledOnce();
  });

  it("解析失败返回不可用，由原生侧启用降级", () => {
    const report = vi.fn();
    const html = createSvgaGiftDocument("invalid");
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)![1];
    runInNewContext(script, { window: { ReactNativeWebView: { postMessage: report } }, SVGA: {} });
    expect(report).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ type: "unavailable" }));
  });
});
