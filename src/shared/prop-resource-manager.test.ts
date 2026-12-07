import { describe, expect, it, vi } from "vitest";
import { createPropResourceManager } from "./prop-resource-manager";

describe("道具资源管理器", () => {
  it("相同地址并发请求共用一次下载，取消一个调用不影响其他调用", async () => {
    let finish!: (value: string) => void;
    const download = vi.fn(() => new Promise<string>((resolve) => { finish = resolve; }));
    const manager = createPropResourceManager({ load: download });
    const controller = new AbortController();
    const cancelled = manager.get("https://example.com/a.svga", { signal: controller.signal });
    const active = manager.get("https://example.com/a.svga");
    await Promise.resolve();
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
    finish("file:///cached.svga");
    await expect(active).resolves.toBe("file:///cached.svga");
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("下载失败后允许重试，新地址不复用旧资源", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("失败")).mockResolvedValueOnce("file:///a").mockResolvedValueOnce("file:///b");
    const manager = createPropResourceManager({ load });
    await expect(manager.get("https://example.com/a")).rejects.toThrow("失败");
    await expect(manager.get("https://example.com/a")).resolves.toBe("file:///a");
    await expect(manager.get("https://example.com/b")).resolves.toBe("file:///b");
    expect(load).toHaveBeenCalledTimes(3);
  });
});
