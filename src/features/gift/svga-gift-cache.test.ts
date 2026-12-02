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
    await expect(first).resolves.toEqual({ html: "<html>c3ZnYQ==</html>" });
    expect(cache.getCachedSvgaDocument(url)).toEqual({ html: "<html>c3ZnYQ==</html>" });
    await cache.loadSvgaDocument(url);
    cache.preloadSvgaGift(url);
    expect(fetchResource).toHaveBeenCalledOnce();
    expect(readResource).toHaveBeenCalledOnce();
    expect(closeResource).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("大素材只缓存本地路径，预热和播放不再转 base64，文件被系统清理后重新下载", async () => {
    const document = { uri: "file:///cache/gift.html", readAccessUrl: "file:///cache/" };
    let available = false;
    const disk = {
      read: vi.fn(async () => available ? document : undefined),
      download: vi.fn(async () => { available = true; return document; }),
      isAvailable: () => available,
      remove: vi.fn(() => { available = false; }),
    };
    openDisk.mockResolvedValue(disk);
    expect(await cache.loadSvgaDocument(url)).toBe(document);
    expect(cache.getCachedSvgaDocument(url)).toBe(document);
    await cache.loadSvgaDocument(url);
    expect(disk.download).toHaveBeenCalledOnce();
    expect(fetchResource).not.toHaveBeenCalled();
    expect(readResource).not.toHaveBeenCalled();
    available = false;
    expect(cache.getCachedSvgaDocument(url)).toBeUndefined();
    await cache.loadSvgaDocument(url);
    expect(disk.download).toHaveBeenCalledTimes(2);
    await cache.discardSvgaDocument(url);
    expect(disk.remove).toHaveBeenCalledOnce();
    await cache.loadSvgaDocument(url);
    expect(disk.download).toHaveBeenCalledTimes(3);
  });

  it("超出内存上限的兼容 HTML 不驻留内存", async () => {
    const base64 = "AAAA".repeat(4 * 1024 * 1024);
    fetchResource.mockResolvedValue(response(base64));
    expect((await cache.loadSvgaDocument(url)).html?.length).toBeGreaterThan(base64.length);
    expect(cache.getCachedSvgaDocument(url)).toBeUndefined();
  });

  it("本地已有素材时只恢复播放器页面，不重新下载", async () => {
    const document = { uri: "file:///cache/gift.html", readAccessUrl: "file:///cache/" };
    const disk = { read: vi.fn(async () => document), download: vi.fn(), isAvailable: () => true };
    openDisk.mockResolvedValue(disk);
    await expect(cache.loadSvgaDocument(url)).resolves.toEqual(document);
    expect(disk.download).not.toHaveBeenCalled();
    expect(fetchResource).not.toHaveBeenCalled();
  });

  it("下载失败不会污染缓存，实际播放可重新请求", async () => {
    fetchResource.mockRejectedValueOnce(new Error("网络失败"));
    await expect(cache.loadSvgaDocument(url)).rejects.toThrow("网络失败");
    expect(cache.getCachedSvgaDocument(url)).toBeUndefined();
    await expect(cache.loadSvgaDocument(url)).resolves.toEqual({ html: "<html>c3ZnYQ==</html>" });
    expect(fetchResource).toHaveBeenCalledTimes(2);
  });

  it("二十秒超时终止下载并释放请求，随后可重试", async () => {
    fetchResource.mockImplementationOnce(() => new Promise(() => {}));
    const request = cache.loadSvgaDocument(url);
    const rejected = expect(request).rejects.toThrow("下载超时");
    await vi.advanceTimersByTimeAsync(20_000);
    await rejected;
    expect(fetchResource.mock.calls[0][1].signal.aborted).toBe(true);
    await expect(cache.loadSvgaDocument(url)).resolves.toEqual({ html: "<html>c3ZnYQ==</html>" });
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

  it("快速切换取消旧选择，实际播放抢占预取且不会被限额丢弃", async () => {
    fetchResource.mockImplementation(() => new Promise(() => {}));
    const cancelFirst = cache.preloadSvgaGift("https://example.test/1.svga");
    await vi.advanceTimersByTimeAsync(0);
    cancelFirst?.();
    const cancelSecond = cache.preloadSvgaGift("https://example.test/2.svga");
    await vi.advanceTimersByTimeAsync(0);
    const playing = expect(cache.loadSvgaDocument(url)).rejects.toThrow("下载超时");
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchResource).toHaveBeenCalledTimes(3);
    expect(fetchResource.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetchResource.mock.calls[1][1].signal.aborted).toBe(true);
    cancelSecond?.();
    await vi.advanceTimersByTimeAsync(20_000);
    await playing;
  });

  it("非法资源地址不发起网络请求", async () => {
    await expect(cache.loadSvgaDocument("file:///secret.svga")).rejects.toThrow("无效");
    cache.preloadSvgaGift(undefined);
    expect(fetchResource).not.toHaveBeenCalled();
  });
});
