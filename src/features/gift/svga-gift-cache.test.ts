import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./svga-gift-document", () => ({ createSvgaGiftDocument: (data: string) => `<html>${data}</html>` }));
const { openDisk } = vi.hoisted(() => ({ openDisk: vi.fn() }));
vi.mock("./svga-gift-disk-cache", () => ({ openSvgaDiskCache: openDisk }));
let cache: typeof import("./svga-gift-cache");
const fetchResource = vi.fn();
const readResource = vi.fn();
const closeResource = vi.fn();
const url = "https://example.test/gift.svga";

function response(data = "c3ZnYQ==") {
  return { ok: true, blob: async () => ({ data, close: closeResource }) };
}

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  openDisk.mockReset().mockResolvedValue(undefined);
  fetchResource.mockReset().mockResolvedValue(response());
  readResource.mockClear();
  closeResource.mockClear();
  vi.stubGlobal("fetch", fetchResource);
  vi.stubGlobal("FileReader", class {
    result: string | null = null;
    onload?: () => void;
    readAsDataURL(blob: { data: string }) {
      readResource();
      this.result = `data:application/octet-stream;base64,${blob.data}`;
      this.onload?.();
    }
  });
  cache = await import("./svga-gift-cache");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SVGA 预加载与有界缓存", () => {
  it("选中礼物预加载和实际播放共用一个下载，连续播放不再下载或转码", async () => {
    let resolve!: (value: ReturnType<typeof response>) => void;
    fetchResource.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    cache.preloadSvgaGift(url);
    const first = cache.loadSvgaDocument(url);
    expect(cache.loadSvgaDocument(url)).toBe(first);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchResource).toHaveBeenCalledOnce();
    resolve(response());
    await expect(first).resolves.toBe("<html>c3ZnYQ==</html>");
    expect(cache.getCachedSvgaDocument(url)).toBe("<html>c3ZnYQ==</html>");
    await cache.loadSvgaDocument(url);
    cache.preloadSvgaGift(url);
    expect(fetchResource).toHaveBeenCalledOnce();
    expect(readResource).toHaveBeenCalledOnce();
    expect(closeResource).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("超出内存上限的素材写盘，后续播放命中磁盘且可清除无效素材", async () => {
    const base64 = "AAAA".repeat(4 * 1024 * 1024);
    let stored: string | undefined;
    const disk = {
      read: vi.fn(async () => stored),
      write: vi.fn((data: string) => { stored = data; }),
      remove: vi.fn(() => { stored = undefined; }),
    };
    openDisk.mockResolvedValue(disk);
    fetchResource.mockResolvedValue(response(base64));
    expect((await cache.loadSvgaDocument(url)).length).toBeGreaterThan(base64.length);
    expect(cache.getCachedSvgaDocument(url)).toBeUndefined();
    await cache.loadSvgaDocument(url);
    expect(disk.write).toHaveBeenCalledOnce();
    expect(fetchResource).toHaveBeenCalledOnce();
    await cache.discardSvgaDocument(url);
    expect(disk.remove).toHaveBeenCalledOnce();
    await cache.loadSvgaDocument(url);
    expect(fetchResource).toHaveBeenCalledTimes(2);
  });

  it("下载失败不会污染缓存，实际播放可重新请求", async () => {
    fetchResource.mockRejectedValueOnce(new Error("网络失败"));
    await expect(cache.loadSvgaDocument(url)).rejects.toThrow("网络失败");
    expect(cache.getCachedSvgaDocument(url)).toBeUndefined();
    await expect(cache.loadSvgaDocument(url)).resolves.toContain("c3ZnYQ==");
    expect(fetchResource).toHaveBeenCalledTimes(2);
  });

  it("二十秒超时终止下载并释放请求，随后可重试", async () => {
    fetchResource.mockImplementationOnce(() => new Promise(() => {}));
    const request = cache.loadSvgaDocument(url);
    const rejected = expect(request).rejects.toThrow("下载超时");
    await vi.advanceTimersByTimeAsync(20_000);
    await rejected;
    expect(fetchResource.mock.calls[0][1].signal.aborted).toBe(true);
    await expect(cache.loadSvgaDocument(url)).resolves.toContain("c3ZnYQ==");
    expect(fetchResource).toHaveBeenCalledTimes(2);
  });

  it("五分钟后重新读取素材，缓存最多保留四份且优先保留最近使用项", async () => {
    const urls = [1, 2, 3, 4, 5].map((id) => `https://example.test/${id}.svga`);
    for (const next of urls.slice(0, 4)) {
      await cache.loadSvgaDocument(next);
    }
    cache.getCachedSvgaDocument(urls[0]);
    await cache.loadSvgaDocument(urls[4]);
    expect(cache.getCachedSvgaDocument(urls[0])).toBeDefined();
    expect(cache.getCachedSvgaDocument(urls[1])).toBeUndefined();
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(cache.getCachedSvgaDocument(urls[4])).toBeUndefined();
    await cache.loadSvgaDocument(urls[4]);
    expect(fetchResource).toHaveBeenCalledTimes(6);
  });

  it("快速切换礼物最多并发预加载两份，但不会挡住实际播放的下载", async () => {
    fetchResource.mockImplementation(() => new Promise(() => {}));
    cache.preloadSvgaGift("https://example.test/1.svga");
    cache.preloadSvgaGift("https://example.test/2.svga");
    cache.preloadSvgaGift(url);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchResource).toHaveBeenCalledTimes(2);
    const playing = expect(cache.loadSvgaDocument(url)).rejects.toThrow("下载超时");
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchResource).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(20_000);
    await playing;
  });

  it("非法资源地址不发起网络请求", async () => {
    await expect(cache.loadSvgaDocument("file:///secret.svga")).rejects.toThrow("无效");
    cache.preloadSvgaGift(undefined);
    expect(fetchResource).not.toHaveBeenCalled();
  });
});
