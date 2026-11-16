import { beforeEach, describe, expect, it, vi } from "vitest";

const { storageMock } = vi.hoisted(() => ({
  storageMock: {
    get: vi.fn(),
    set: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
  },
}));

vi.mock("@/core/storage/storage", () => ({ storage: storageMock }));

import { parseOrderReviewSnapshotCache } from "./order-review-cache";
import type { OrderReviewSnapshot } from "./order-review-cache";

/** 模块级内存 Map / hydrated 标记需要每个用例独立实例 */
async function loadCacheModule() {
  const module = await import("./order-review-cache");
  return module;
}

/** 灌入持久化数据的 .then 链在微任务里完成 */
async function flushMicrotasks() {
  for (let i = 0; i < 4; i += 1) {
    await Promise.resolve();
  }
}

const snapshot: OrderReviewSnapshot = {
  reviewId: 42,
  rating: 5,
  content: "很棒",
  imageUrls: ["https://cdn.example.com/a.jpg"],
  anonymous: true,
};

describe("已评价快照缓存", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    storageMock.get.mockResolvedValue(null);
    storageMock.set.mockResolvedValue(undefined);
  });

  it("解析持久化快照：正常条目读出，脏 JSON/非法条目逐条容错", () => {
    expect(parseOrderReviewSnapshotCache(null)).toEqual(new Map());
    expect(parseOrderReviewSnapshotCache("")).toEqual(new Map());
    expect(parseOrderReviewSnapshotCache("not json")).toEqual(new Map());
    expect(parseOrderReviewSnapshotCache('{"a":1}')).toEqual(new Map());
    expect(parseOrderReviewSnapshotCache("[]")).toEqual(new Map());

    const raw = JSON.stringify({
      "DJ100": {
        reviewId: 42,
        rating: 99,
        content: "很棒",
        imageUrls: ["https://cdn.example.com/a.jpg", "", 123],
        anonymous: true,
      },
      "DJ101": { reviewId: -1, rating: 0 },
      bad: "not-an-object",
      "": { rating: 3 },
    });
    const parsed = parseOrderReviewSnapshotCache(raw);
    expect(parsed.get("DJ100")).toEqual({
      reviewId: 42,
      rating: 5,
      content: "很棒",
      imageUrls: ["https://cdn.example.com/a.jpg"],
      anonymous: true,
    });
    expect(parsed.get("DJ101")).toEqual({
      reviewId: undefined,
      // rating 0 走 || 5 兜底（与 PC 端 Number(vo.rating) || 5 口径一致）
      rating: 5,
      content: "",
      imageUrls: [],
      anonymous: false,
    });
    expect(parsed.has("bad")).toBe(false);
    expect(parsed.has("")).toBe(false);
  });

  it("save 后内存立即可读，并写回持久化存储", async () => {
    const cache = await loadCacheModule();

    cache.saveOrderReviewSnapshot("DJ100", snapshot);

    expect(cache.getOrderReviewSnapshot("DJ100")).toEqual(snapshot);
    expect(storageMock.set).toHaveBeenCalledTimes(1);
    const [key, raw] = storageMock.set.mock.calls[0] as [string, string];
    expect(key).toBe("pzdj_order_review_cache_v1");
    expect(parseOrderReviewSnapshotCache(raw).get("DJ100")).toEqual(snapshot);
  });

  it("clear 后快照不可读，空单号不产生读写", async () => {
    const cache = await loadCacheModule();

    cache.saveOrderReviewSnapshot("DJ100", snapshot);
    cache.clearOrderReviewSnapshot("DJ100");
    expect(cache.getOrderReviewSnapshot("DJ100")).toBeNull();

    storageMock.set.mockClear();
    storageMock.get.mockClear();
    cache.saveOrderReviewSnapshot("", snapshot);
    cache.getOrderReviewSnapshot("");
    cache.clearOrderReviewSnapshot("");
    expect(storageMock.set).not.toHaveBeenCalled();
    expect(storageMock.get).not.toHaveBeenCalled();
  });

  it("首次访问灌入持久化快照，但不覆盖本会话已写入的条目", async () => {
    const persisted = JSON.stringify({
      "DJ200": { reviewId: 7, rating: 4, content: "服务好", anonymous: false, imageUrls: [] },
      "DJ201": { reviewId: 8, rating: 2, content: "旧数据", anonymous: false, imageUrls: [] },
    });
    storageMock.get.mockResolvedValue(persisted);

    const cache = await loadCacheModule();
    // 本会话先写入 DJ201（提交评价），再触发首次访问灌入
    cache.saveOrderReviewSnapshot("DJ201", { rating: 5, content: "新提交", imageUrls: [], anonymous: true });
    cache.getOrderReviewSnapshot("DJ200");
    await flushMicrotasks();

    expect(cache.getOrderReviewSnapshot("DJ200")).toMatchObject({ reviewId: 7, rating: 4 });
    expect(cache.getOrderReviewSnapshot("DJ201")).toMatchObject({ rating: 5, content: "新提交" });
  });
});
