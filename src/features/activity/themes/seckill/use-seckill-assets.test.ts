import { describe, expect, it, vi } from "vitest";
import { ACTIVITY_SECKILL_ASSETS } from "./assets";
import { parseSeckillAssets, prepareSeckillAssets } from "./use-seckill-assets";

vi.mock("expo-image", () => ({ Image: { prefetch: vi.fn() } }));
vi.mock("react-native", () => ({ AppState: {} }));
vi.mock("expo-router", () => ({ useFocusEffect: vi.fn() }));
vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));

describe("活动图片配置", () => {
  it("只覆盖合法图片地址并保留其他默认值", () => {
    const value = parseSeckillAssets(JSON.stringify({ bg: "https://example.com/new.webp", title88: "javascript:bad", unknown: "https://example.com/x" }));
    expect(value.bg).toBe("https://example.com/new.webp");
    expect(value.title88).toBe(ACTIVITY_SECKILL_ASSETS.title88);
    expect(value.price880).toBe(ACTIVITY_SECKILL_ASSETS.price880);
    expect(value).not.toHaveProperty("unknown");
  });
  it.each([null, "", "{", "[]", "null"])("空值和非法配置使用默认图片", (value) => {
    expect(parseSeckillAssets(value)).toEqual(ACTIVITY_SECKILL_ASSETS);
  });
});


describe("首屏图片准备", () => {
  it("等待配置和对应价格的关键图片，完成后才返回新资源", async () => {
    const assets = { ...ACTIVITY_SECKILL_ASSETS, bg: "https://example.com/new.png" };
    let finish!: (success: boolean) => void;
    const prefetch = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const result = prepareSeckillAssets(async () => assets, true, prefetch);
    await Promise.resolve();
    expect(prefetch).toHaveBeenCalledWith([assets.bg, assets.title88, assets.price880]);
    finish(true);
    expect(await result).toEqual(assets);
  });
  it("配置失败或关键图加载失败时使用默认资源", async () => {
    expect(await prepareSeckillAssets(async () => { throw new Error("offline"); }, false)).toEqual(ACTIVITY_SECKILL_ASSETS);
    const prefetch = vi.fn(async () => false);
    expect(await prepareSeckillAssets(async () => ({ ...ACTIVITY_SECKILL_ASSETS }), false, prefetch)).toEqual(ACTIVITY_SECKILL_ASSETS);
    expect(prefetch).toHaveBeenCalledWith([ACTIVITY_SECKILL_ASSETS.bg, ACTIVITY_SECKILL_ASSETS.title99, ACTIVITY_SECKILL_ASSETS.price990]);
  });
  it("超时时使用默认资源，迟到的结果不会替换返回值", async () => {
    vi.useFakeTimers();
    try {
      const result = prepareSeckillAssets(() => new Promise(() => {}), true, vi.fn(), 100);
      await vi.advanceTimersByTimeAsync(100);
      expect(await result).toEqual(ACTIVITY_SECKILL_ASSETS);
    } finally {
      vi.useRealTimers();
    }
  });
});
