import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PrivateGiftShop } from "./gift.api";
import { prefetchGiftCatalog } from "./gift-prefetch";

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("./svga-gift-cache", () => ({ loadSvgaDocument: load }));
const shop: PrivateGiftShop = {
  enabled: true, quantities: [1], categories: [{ categoryId: "all", name: "礼物", gifts: [
    { giftId: "vip", name: "专属", price: 1, memberExclusiveLabel: "VIP", mobileAnimationUrl: "https://test/vip" },
    { giftId: "static", name: "静态", price: 1 },
    ...["a", "a", "b", "c"].map((id, index) => ({ giftId: id + index, name: id, price: 1, mobileAnimationUrl: `https://test/${id}` })),
  ] }],
};
beforeEach(() => {
  load.mockReset().mockResolvedValue({ uri: "file://cached" });
});
afterEach(() => vi.restoreAllMocks());

it("按展示顺序仅取两种可赠送素材，URL 去重，排除静态和会员专属", async () => {
  const signal = new AbortController().signal;
  await prefetchGiftCatalog(shop, signal);
  expect(load.mock.calls.map(([url]) => url)).toEqual(["https://test/a", "https://test/b"]);
  expect(load.mock.calls[0][1]).toMatchObject({ signal, priority: "background", maxBytes: 18 * 1024 * 1024 });
});

it("只通知首个成功下载的动效预解码，第二份不额外占用位图内存", async () => {
  const prepare = vi.fn();
  await prefetchGiftCatalog(shop, new AbortController().signal, prepare);
  expect(prepare).toHaveBeenCalledExactlyOnceWith(shop.categories[0].gifts[2]);
  prepare.mockClear();
  load.mockRejectedValueOnce(new Error("下载失败"));
  await prefetchGiftCatalog(shop, new AbortController().signal, prepare);
  expect(prepare).toHaveBeenCalledExactlyOnceWith(shop.categories[0].gifts[4]);
});

it("预取被取消后不挂载迟到的素材播放器", async () => {
  const prepare = vi.fn();
  const controller = new AbortController();
  load.mockImplementationOnce(async () => { controller.abort(); });
  await prefetchGiftCatalog(shop, controller.signal, prepare);
  expect(prepare).not.toHaveBeenCalled();
});

it("第二份只能使用剩余流量，总预算 32 MiB，每份最多 18 MiB", async () => {
  load.mockImplementation(async (_url, { onBytes }) => { onBytes(16 * 1024 * 1024); return {}; });
  await prefetchGiftCatalog(shop, new AbortController().signal);
  expect(load.mock.calls[1][1].maxBytes).toBe(16 * 1024 * 1024);
});

it("第一份失败可以继续下一份，离开页面后不再排队", async () => {
  load.mockRejectedValueOnce(new Error("下载失败"));
  await prefetchGiftCatalog(shop, new AbortController().signal);
  expect(load).toHaveBeenCalledTimes(2);
  load.mockClear();
  const controller = new AbortController();
  load.mockImplementationOnce(async () => { controller.abort(); });
  await prefetchGiftCatalog(shop, controller.signal);
  expect(load).toHaveBeenCalledOnce();
});

it("商店关闭、页面已取消和无有效素材不预取", async () => {
  const controller = new AbortController();
  controller.abort();
  await prefetchGiftCatalog(shop, controller.signal);
  await prefetchGiftCatalog({ ...shop, enabled: false }, new AbortController().signal);
  await prefetchGiftCatalog({ ...shop, categories: [] }, new AbortController().signal);
  expect(load).not.toHaveBeenCalled();
});
