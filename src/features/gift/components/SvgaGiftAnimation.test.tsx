import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SvgaGiftAnimation } from "./SvgaGiftAnimation";

const { cached, load } = vi.hoisted(() => ({ cached: new Map<string, string>(), load: vi.fn() }));
vi.mock("../svga-gift-cache", () => ({ getCachedSvgaDocument: (url: string) => cached.get(url), loadSvgaDocument: load }));
vi.mock("react-native", () => ({ StyleSheet: { absoluteFill: {}, create: <T,>(value: T) => value } }));
vi.mock("react-native-webview", () => ({ WebView: "WebView" }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const WebView = "WebView" as ElementType;
const url = "https://example.test/gift.svga";
const finished = vi.fn();
const started = vi.fn();
const unavailable = vi.fn();
let renderer: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  cached.clear();
  load.mockReset().mockImplementation(() => new Promise(() => {}));
  finished.mockClear();
  started.mockClear();
  unavailable.mockClear();
});
afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.useRealTimers();
});

async function mount() {
  await act(async () => { renderer = create(<SvgaGiftAnimation url={url} onStarted={started} onFinished={finished} onUnavailable={unavailable} />); });
}
function message(data: string) {
  act(() => { renderer!.root.findByType(WebView).props.onMessage({ nativeEvent: { data } }); });
}

describe("SVGA 缓存播放", () => {
  it("命中预加载缓存时直接挂载播放器，不等待下载 Promise", async () => {
    cached.set(url, "cached-html");
    await mount();
    expect(renderer!.root.findByType(WebView).props.source).toEqual({ html: "cached-html" });
    expect(started).not.toHaveBeenCalled();
    message("started");
    message("started");
    expect(started).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(unavailable).not.toHaveBeenCalled();
    expect(finished).not.toHaveBeenCalled();
    message("finished");
    message("finished");
    expect(finished).toHaveBeenCalledOnce();
  });

  it("父组件更新不重新下载、不重新加载 WebView，也不把播放误判为五秒加载超时", async () => {
    cached.set(url, "cached-html");
    await mount();
    const source = renderer!.root.findByType(WebView).props.source;
    message("started");
    const nextFinished = vi.fn();
    await act(async () => { renderer!.update(<SvgaGiftAnimation url={url} onFinished={nextFinished} onUnavailable={vi.fn()} />); });
    expect(renderer!.root.findByType(WebView).props.source).toBe(source);
    expect(load).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(nextFinished).not.toHaveBeenCalled();
    message("finished");
    expect(nextFinished).toHaveBeenCalledOnce();
    expect(finished).not.toHaveBeenCalled();
  });

  it("首次下载完成后播放，关闭当前舞台忽略晚到结果", async () => {
    let resolve!: (html: string) => void;
    load.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    await mount();
    expect(renderer!.root.findAllByType(WebView)).toHaveLength(0);
    await act(async () => { resolve("downloaded-html"); });
    expect(renderer!.root.findByType(WebView).props.source.html).toBe("downloaded-html");
    let resolveLate!: (html: string) => void;
    load.mockImplementationOnce(() => new Promise((done) => { resolveLate = done; }));
    await act(async () => {
      renderer!.update(<SvgaGiftAnimation url="https://example.test/late.svga" onFinished={finished} onUnavailable={unavailable} />);
    });
    await act(async () => { renderer!.unmount(); });
    renderer = undefined;
    await act(async () => { resolveLate("late-html"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(unavailable).not.toHaveBeenCalled();
    expect(finished).not.toHaveBeenCalled();
  });

  it("下载超时只降级一次，素材地址切换会重置播放器", async () => {
    await mount();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(unavailable).toHaveBeenCalledOnce();
    cached.set("https://example.test/next.svga", "next-html");
    await act(async () => {
      renderer!.update(<SvgaGiftAnimation url="https://example.test/next.svga" onFinished={finished} onUnavailable={unavailable} />);
    });
    expect(renderer!.root.findByType(WebView).props.source.html).toBe("next-html");
    message("started");
    message("finished");
    expect(finished).toHaveBeenCalledOnce();
    expect(unavailable).toHaveBeenCalledOnce();
  });
});
