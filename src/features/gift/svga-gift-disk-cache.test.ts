import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openSvgaDiskCache } from "./svga-gift-disk-cache";

const { files, download, base64, write } = vi.hoisted(() => ({
  files: new Map<string, { size: number; time: number; text?: string }>(),
  download: vi.fn(), base64: vi.fn(), write: vi.fn(),
}));

vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA256" },
  digestStringAsync: async (_algorithm: string, url: string) => url.split("/").at(-1)!.replace(".svga", ""),
  randomUUID: () => "unique",
}));
vi.mock("./svga-gift-document", () => ({ createSvgaGiftDocument: (uri: string, type: string) => `player:${type}:${uri}` }));
vi.mock("expo-file-system", () => {
  const path = (parts: (string | { uri: string })[]) => parts.map((part) => typeof part === "string" ? part : part.uri).join("/");
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = path(parts); }
    static downloadFileAsync = download;
    get name() { return this.uri.split("/").at(-1)!; }
    get exists() { return files.has(this.uri); }
    get size() { return files.get(this.uri)?.size ?? 0; }
    get modificationTime() { return files.get(this.uri)?.time ?? 0; }
    base64 = base64;
    delete() { files.delete(this.uri); }
    rename(name: string) {
      const value = files.get(this.uri)!;
      files.delete(this.uri);
      this.uri = this.uri.slice(0, this.uri.lastIndexOf("/") + 1) + name;
      files.set(this.uri, value);
    }
    write(text: string) {
      write(text);
      files.set(this.uri, { text, size: text.length, time: Date.now() });
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = path(parts); }
    create() {}
    list() { return [...files.keys()].filter((uri) => uri.startsWith(this.uri + "/")).map((uri) => new File(uri)); }
  }
  return { File, Directory, Paths: { cache: "file:///cache" } };
});

const url = "https://example.test/large.svga";
const root = "file:///cache/gift-svga";
const signal = () => new AbortController().signal;

beforeEach(() => {
  vi.useFakeTimers();
  files.clear();
  base64.mockReset();
  write.mockReset();
  download.mockReset().mockImplementation(async (_url: string, file: { uri: string }) => {
    files.set(file.uri, { size: 16_639_164, time: Date.now() });
    return file;
  });
});
afterEach(() => vi.useRealTimers());

describe("SVGA 原生文件缓存", () => {
  it("16 MB 素材原生下载落盘，页面只含路径，命中磁盘不再读取 base64", async () => {
    const disk = (await openSvgaDiskCache(url))!;
    expect(await disk.read()).toBeUndefined();
    const abortSignal = signal();
    expect(await disk.download(abortSignal)).toEqual({ uri: `${root}/large.html`, readAccessUrl: root });
    expect(download).toHaveBeenCalledWith(url, expect.anything(), { signal: abortSignal, onProgress: undefined });
    expect(files.get(`${root}/large.svga`)?.size).toBe(16_639_164);
    expect(files.get(`${root}/large.html`)?.text).toBe(`player:file:${root}/large.svga`);
    expect([...files.keys()].some((key) => key.endsWith(".tmp"))).toBe(false);
    expect(disk.isAvailable()).toBe(true);
    expect(await disk.read()).toEqual({ uri: `${root}/large.html`, readAccessUrl: root });
    expect(base64).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledOnce();
    disk.remove();
    expect(files.size).toBe(0);
    expect(disk.isAvailable()).toBe(false);
  });

  it("兼容已有二进制缓存并更新页面，不重新下载", async () => {
    files.set(`${root}/large.svga`, { size: 16_639_164, time: Date.now() });
    const disk = (await openSvgaDiskCache(url))!;
    expect((await disk.read())?.uri).toBe(`${root}/large.html`);
    expect(download).not.toHaveBeenCalled();
    expect(base64).not.toHaveBeenCalled();
  });

  it.each([0, 97 * 1024 * 1024])("大小 %i 的无效文件不发布为缓存", async (size) => {
    download.mockImplementationOnce(async (_url: string, file: { uri: string }) => {
      files.set(file.uri, { size, time: Date.now() });
      return file;
    });
    const disk = (await openSvgaDiskCache(url))!;
    await expect(disk.download(signal())).rejects.toThrow("大小无效");
    expect(files.size).toBe(0);
  });

  it("取消或下载失败清理残留半文件，不能被后续读取命中", async () => {
    const controller = new AbortController();
    download.mockImplementationOnce(async (_url: string, file: { uri: string }) => {
      files.set(file.uri, { size: 1024, time: Date.now() });
      controller.abort();
      return file;
    });
    const disk = (await openSvgaDiskCache(url))!;
    await expect(disk.download(controller.signal)).rejects.toThrow("已取消");
    expect(files.size).toBe(0);
    download.mockImplementationOnce(async (_url: string, file: { uri: string }) => {
      files.set(file.uri, { size: 1024, time: Date.now() });
      throw new Error("断网");
    });
    await expect(disk.download(signal())).rejects.toThrow("断网");
    expect(files.size).toBe(0);
    expect(await disk.read()).toBeUndefined();
  });

  it("没有进度事件仍按最终大小检查预算，超限不发布缓存", async () => {
    const controller = new AbortController();
    const disk = (await openSvgaDiskCache(url))!;
    const progress = vi.fn(({ bytesWritten }: { bytesWritten: number }) => {
      if (bytesWritten > 1024) {
        controller.abort();
      }
    });
    await expect(disk.download(controller.signal, progress)).rejects.toThrow("取消");
    expect(progress).toHaveBeenCalledWith({ bytesWritten: 16_639_164, totalBytes: 16_639_164 });
    expect(files.size).toBe(0);
  });

  it("清理旧资源同时清理页面，保留另一份正在下载的临时文件", async () => {
    files.set(`${root}/other-pending.tmp`, { size: 1024, time: Date.now() });
    files.set(`${root}/expired.svga`, { size: 1024, time: Date.now() - 8 * 86400_000 });
    files.set(`${root}/expired.html`, { size: 100, time: Date.now() });
    for (let index = 0; index < 6; index += 1) {
      files.set(`${root}/old-${index}.svga`, { size: 16 * 1024 * 1024, time: Date.now() - index - 1 });
      files.set(`${root}/old-${index}.html`, { size: 100, time: Date.now() });
    }
    const disk = (await openSvgaDiskCache(url))!;
    await disk.download(signal());
    expect(files.has(`${root}/other-pending.tmp`)).toBe(true);
    expect(files.has(`${root}/expired.svga`)).toBe(false);
    expect(files.has(`${root}/expired.html`)).toBe(false);
    expect(files.has(`${root}/old-5.svga`)).toBe(false);
    expect(files.has(`${root}/old-5.html`)).toBe(false);
    expect(disk.isAvailable()).toBe(true);
  });

  it("超过七天及被系统删除的文件不会继续返回缓存命中", async () => {
    const disk = (await openSvgaDiskCache(url))!;
    await disk.download(signal());
    await vi.advanceTimersByTimeAsync(7 * 86400_000);
    expect(disk.isAvailable()).toBe(false);
    expect(await disk.read()).toBeUndefined();
    expect(files.has(`${root}/large.svga`)).toBe(false);
  });
});
