import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SvgaGiftAnimation } from "./SvgaGiftAnimation";
import type { SvgaGiftDocument } from "../svga-gift-source";

const { cached, load, discard } = vi.hoisted(() => ({ cached: new Map<string, SvgaGiftDocument>(), load: vi.fn(), discard: vi.fn() }));
vi.mock("../svga-gift-cache", () => ({ getCachedSvgaDocument: (url: string) => cached.get(url), loadSvgaDocument: load, discardSvgaDocument: discard, prioritizeSvgaGift: vi.fn() }));
vi.mock("react-native", () => ({ StyleSheet: { absoluteFill: {}, create: <T,>(value: T) => value } }));
vi.mock("react-native-webview", () => ({ WebView: "WebView" }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const WebView = "WebView" as ElementType;
const url = "https://example.test/gift.svga";
const finished = vi.fn();
const started = vi.fn();
const unavailable = vi.fn();
const inject = vi.fn();
let renderer: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  cached.clear();
  discard.mockClear();
  load.mockReset().mockImplementation(() => new Promise(() => {}));
  finished.mockClear();
  started.mockClear();
  unavailable.mockClear();
  inject.mockClear();
});
afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.useRealTimers();
});

async function mount(active = true) {
  await act(async () => { renderer = create(<SvgaGiftAnimation url={url} active={active} onStarted={started} onFinished={finished} onUnavailable={unavailable} />, {
    createNodeMock: () => ({ injectJavaScript: inject }),
  }); });
}
function message(type: string, id = url) {
  act(() => { renderer!.root.findByType(WebView).props.onMessage({ nativeEvent: { data: JSON.stringify({ type, id }) } }); });
}

describe("SVGA 缓存播放", () => {
  it("命中预加载缓存时直接挂载播放器，不等待下载 Promise", async () => {
    cached.set(url, { html: "cached-html" });
    await mount();
    expect(renderer!.root.findByType(WebView).props.source).toEqual({ html: "cached-html" });
    expect(started).not.toHaveBeenCalled();
    message("ready");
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
    cached.set(url, { html: "cached-html" });
    await mount();
    const source = renderer!.root.findByType(WebView).props.source;
    message("ready");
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
    let resolve!: (document: SvgaGiftDocument) => void;
    load.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    await mount();
    expect(renderer!.root.findAllByType(WebView)).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(unavailable).not.toHaveBeenCalled();
    await act(async () => { resolve({ html: "downloaded-html" }); });
    expect(renderer!.root.findByType(WebView).props.source.html).toBe("downloaded-html");
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(unavailable).not.toHaveBeenCalled();
    message("ready");
    expect(inject).toHaveBeenCalledWith(`window.__giftPlayback?.play(${JSON.stringify(url)}); true;`);
    let resolveLate!: (document: SvgaGiftDocument) => void;
    load.mockImplementationOnce(() => new Promise((done) => { resolveLate = done; }));
    await act(async () => {
      renderer!.update(<SvgaGiftAnimation url="https://example.test/late.svga" onFinished={finished} onUnavailable={unavailable} />);
    });
    await act(async () => { renderer!.unmount(); });
    renderer = undefined;
    await act(async () => { resolveLate({ html: "late-html" }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(unavailable).not.toHaveBeenCalled();
    expect(finished).not.toHaveBeenCalled();
  });

  it("解码超时只降级一次，素材地址切换会重置播放器", async () => {
    cached.set(url, { html: "cached-html" });
    await mount();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(unavailable).toHaveBeenCalledOnce();
    expect(discard).not.toHaveBeenCalled();
    cached.set("https://example.test/next.svga", { html: "next-html" });
    await act(async () => {
      renderer!.update(<SvgaGiftAnimation url="https://example.test/next.svga" onFinished={finished} onUnavailable={unavailable} />);
    });
    expect(renderer!.root.findByType(WebView).props.source.html).toBe("next-html");
    message("ready");
    message("started", "https://example.test/next.svga");
    message("finished", "https://example.test/next.svga");
    expect(finished).toHaveBeenCalledOnce();
    expect(unavailable).toHaveBeenCalledOnce();
  });

  it("播放器确认素材无效时清理缓存并降级", async () => {
    cached.set(url, { html: "cached-html" });
    await mount();
    message("invalid");
    expect(discard).toHaveBeenCalledExactlyOnceWith(url);
    expect(unavailable).toHaveBeenCalledOnce();
  });

  it("播放结束前始终没有收到首帧时展示降级动效", async () => {
    cached.set(url, { html: "cached-html" });
    await mount();
    message("ready");
    message("finished");
    expect(started).not.toHaveBeenCalled();
    expect(finished).not.toHaveBeenCalled();
    expect(unavailable).toHaveBeenCalledOnce();
  });

  it("选礼预热不播放，点击赠送和后续轮次复用同一个 WebView 与解码结果", async () => {
    cached.set(url, { html: "cached-html" });
    await mount(false);
    const node = renderer!.root.findByType(WebView);
    const source = node.props.source;
    message("ready");
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(inject).toHaveBeenCalledExactlyOnceWith("window.__giftPlayback?.setPresentation?.(false, 25, 25, 1); true;");
    expect(started).not.toHaveBeenCalled();
    expect(unavailable).not.toHaveBeenCalled();
    for (const id of ["batch", "batch:round:1", "next-batch"]) {
      await act(async () => { renderer!.update(<SvgaGiftAnimation url={url} playbackId={id} onStarted={started} onFinished={finished} onUnavailable={unavailable} />); });
      expect(renderer!.root.findByType(WebView)).toBe(node);
      expect(node.props.source).toBe(source);
      expect(inject).toHaveBeenLastCalledWith(`window.__giftPlayback?.play(${JSON.stringify(id)}); true;`);
      message("started", id);
      message("finished", id);
    }
    expect(load).toHaveBeenCalledOnce();
    expect(started).toHaveBeenCalledTimes(3);
    expect(finished).toHaveBeenCalledTimes(3);
    expect(unavailable).not.toHaveBeenCalled();
  });

  it("大礼物首帧前设置铺满，切换规格不重载素材或重启动画", async () => {
    cached.set(url, { html: "cached-html" });
    const props = { url, onFinished: finished, onUnavailable: unavailable };
    await act(async () => { renderer = create(<SvgaGiftAnimation {...props} fillViewport edgeFadePercent={5} horizontalEdgeFadePercent={0} contentScale={1.1} />, {
      createNodeMock: () => ({ injectJavaScript: inject }),
    }); });
    const player = renderer!.root.findByType(WebView);
    const source = player.props.source;
    message("ready");
    expect(inject.mock.calls.slice(-2)).toEqual([
      ["window.__giftPlayback?.setPresentation?.(true, 5, 0, 1.1); true;"],
      [`window.__giftPlayback?.play(${JSON.stringify(url)}); true;`],
    ]);
    message("started");
    inject.mockClear();
    await act(async () => { renderer!.update(<SvgaGiftAnimation {...props} fillViewport edgeFadePercent={5} horizontalEdgeFadePercent={0} contentScale={1.15} />); });
    expect(inject).toHaveBeenCalledExactlyOnceWith("window.__giftPlayback?.setPresentation?.(true, 5, 0, 1.15); true;");
    inject.mockClear();
    await act(async () => { renderer!.update(<SvgaGiftAnimation {...props} fillViewport edgeFadePercent={25} />); });
    expect(inject).toHaveBeenCalledExactlyOnceWith("window.__giftPlayback?.setPresentation?.(true, 25, 25, 1); true;");
    inject.mockClear();
    await act(async () => { renderer!.update(<SvgaGiftAnimation {...props} fillViewport={false} />); });
    expect(inject).toHaveBeenCalledExactlyOnceWith("window.__giftPlayback?.setPresentation?.(false, 25, 25, 1); true;");
    expect(renderer!.root.findByType(WebView)).toBe(player);
    expect(player.props.source).toBe(source);
    expect(load).toHaveBeenCalledOnce();
    expect(finished).not.toHaveBeenCalled();
  });

  it("取消及下一轮开始后忽略上轮晚到的首帧与完成事件", async () => {
    cached.set(url, { html: "cached-html" });
    await mount();
    message("ready");
    message("started");
    await act(async () => { renderer!.update(<SvgaGiftAnimation url={url} active={false} onStarted={started} onFinished={finished} onUnavailable={unavailable} />); });
    expect(inject).toHaveBeenLastCalledWith("window.__giftPlayback?.stop(); true;");
    message("finished");
    expect(finished).not.toHaveBeenCalled();
    await act(async () => { renderer!.update(<SvgaGiftAnimation url={url} playbackId="second" onStarted={started} onFinished={finished} onUnavailable={unavailable} />); });
    message("started");
    message("finished");
    expect(started).toHaveBeenCalledOnce();
    expect(finished).not.toHaveBeenCalled();
    message("started", "second");
    message("finished", "second");
    expect(started).toHaveBeenCalledTimes(2);
    expect(finished).toHaveBeenCalledOnce();
  });

  it("后台预热失败后，真正赠送会重新加载；重试失败只降级一次", async () => {
    load.mockRejectedValueOnce(new Error("素材下载失败"));
    await mount(false);
    expect(unavailable).not.toHaveBeenCalled();
    load.mockResolvedValueOnce({ html: "retry-html" });
    await act(async () => { renderer!.update(<SvgaGiftAnimation url={url} playbackId="send" onFinished={finished} onUnavailable={unavailable} />); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(renderer!.root.findByType(WebView).props.source).toEqual({ html: "retry-html" });
    expect(unavailable).not.toHaveBeenCalled();
    message("ready");
    message("finished", "send");
    expect(unavailable).toHaveBeenCalledOnce();
    expect(finished).not.toHaveBeenCalled();
  });

  it("上一单失败不会永久禁用同一素材，旧播放器消息不能干扰重试", async () => {
    cached.set(url, { html: "cached-html" });
    await mount();
    const oldMessage = renderer!.root.findByType(WebView).props.onMessage;
    message("unavailable");
    load.mockResolvedValueOnce({ html: "retry-html" });
    await act(async () => { renderer!.update(<SvgaGiftAnimation url={url} playbackId="next" onStarted={started} onFinished={finished} onUnavailable={unavailable} />); });
    act(() => { oldMessage({ nativeEvent: { data: JSON.stringify({ type: "invalid" }) } }); });
    expect(discard).not.toHaveBeenCalled();
    message("ready");
    message("started", "next");
    message("finished", "next");
    expect(started).toHaveBeenCalledOnce();
    expect(finished).toHaveBeenCalledOnce();
    expect(unavailable).toHaveBeenCalledOnce();
  });

  it("本地文件播放仅放行当前页面并限制 iOS 读取范围", async () => {
    const document = { uri: "file:///cache/gift-svga/gift.html", readAccessUrl: "file:///cache/gift-svga/" };
    cached.set(url, document);
    await mount();
    const props = renderer!.root.findByType(WebView).props;
    expect(props.source).toEqual({ uri: document.uri });
    expect(props.allowingReadAccessToURL).toBe(document.readAccessUrl);
    expect(props.allowFileAccess).toBe(true);
    expect(props.allowFileAccessFromFileURLs).toBe(true);
    expect(props.allowUniversalAccessFromFileURLs).toBe(false);
    expect(props.onShouldStartLoadWithRequest({ url: document.uri })).toBe(true);
    expect(props.onShouldStartLoadWithRequest({ url: "https://example.test/" })).toBe(false);
    expect(props.onShouldStartLoadWithRequest({ url: "file:///private/secret" })).toBe(false);
  });
});
