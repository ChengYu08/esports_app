import { createRequire } from "node:module";
import { AbortController as NativeAbortController } from "abort-controller";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/core/network/api-client";
import { canRunOrderAction } from "./order-permissions";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
// 测试只保留原生图片资源句柄。
const require = createRequire(import.meta.url);
require.extensions[".svg"] = (module) => { module.exports = 1; };
const { fetchOrderPage, mapOrder } = await import("./order.api");

const raw = { id: 42, receiverUserId: 51, buyerUserId: 10, companions: [{ userId: 52 }] };
const keys = (order: ReturnType<typeof mapOrder>) => order.actions.map(({ key }) => key);
afterEach(() => vi.resetAllMocks());

describe("副陪可见，订单操作仅主陪可用", () => {
  it.each([
    ["PAID", ["reject", "accept"]],
    ["ACCEPTED", ["transferApply", "start"]],
    ["IN_SERVICE", ["transferApply", "free", "complete"]],
    ["COMPLETED", ["free"]],
  ])("%s 主陪保留操作，副陪无卡片操作按钮", (orderStatus, expected) => {
    const data = { ...raw, orderStatus, serviceEndTime: "2020-01-01T00:00:00Z" };
    expect(keys(mapOrder(data, 0, "accept", "51"))).toEqual(expected);
    const secondary = mapOrder(data, 0, "accept", "52");
    expect(keys(secondary)).toEqual([]);
    expect(secondary.buyerUserId).toBe("10");
    expect(canRunOrderAction(secondary, "52")).toBe(false);
  });

  it.each([undefined, "0"])("缺少有效登录身份 %s 时不生成操作", (userId) => {
    expect(keys(mapOrder({ ...raw, orderStatus: "PAID" }, 0, "accept", userId))).toEqual([]);
  });

  it("主陪 ID 缺失时不生成业务操作，下单方沿用原操作", () => {
    expect(keys(mapOrder({ ...raw, receiverUserId: undefined, orderStatus: "PAID" }, 0, "accept", "52"))).toEqual([]);
    expect(keys(mapOrder({ ...raw, orderStatus: "PAID" }, 0, "place", "10"))).toEqual(["cancel"]);
    expect(canRunOrderAction({ scope: "place", receiverUserId: "51" }, "10")).toBe(true);
  });

  it("大整数用户 ID 精确匹配，不能因数值精度误认主陪", () => {
    const data = { ...raw, receiverUserId: "9007199254740992", orderStatus: "ACCEPTED" };
    expect(keys(mapOrder(data, 0, "accept", "9007199254740993"))).toEqual([]);
  });

  it.each(["PENDING", "IN_PROGRESS", "TIMED_OUT"])("转单 %s 时主陪和副陪均无履约操作", (status) => {
    const data = {
      ...raw, orderStatus: "IN_SERVICE", serviceEndTime: "2020-01-01T00:00:00Z",
      orderTransferInfo: { status, viewerIsCurrentReceiver: true },
    };
    expect(keys(mapOrder(data, 0, "accept", "51"))).toEqual([]);
    expect(keys(mapOrder(data, 0, "accept", "52"))).toEqual([]);
  });

  it.each(["REVOKED", "SUCCEEDED"])("转单 %s 后仅当前主陪恢复操作", (status) => {
    const data = { ...raw, orderStatus: "ACCEPTED", orderTransferInfo: { status, viewerIsCurrentReceiver: true } };
    expect(keys(mapOrder(data, 0, "accept", "51"))).toEqual(["transferApply", "start"]);
    expect(keys(mapOrder(data, 0, "accept", "52"))).toEqual([]);
  });

  it("已转出标记优先于主陪 ID，继续保持只读及已转出状态", () => {
    const order = mapOrder({
      ...raw, orderStatus: "ACCEPTED",
      orderTransferInfo: { status: "SUCCEEDED", viewerTransferredOut: true },
    }, 0, "accept", "51");
    expect(keys(order)).toEqual([]);
    expect(order.statusLabel).toBe("已转出");
  });
});

describe("副陪接单查询与连续分页", () => {
  it.each(["place", "accept"] as const)("%s 使用 RN 原生 AbortSignal 时仍能请求订单", async (scope) => {
    const controller = new NativeAbortController();
    const signal = controller.signal as AbortSignal;
    expect("throwIfAborted" in signal).toBe(false);
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { records: [raw], total: 1 } });
    const result = await fetchOrderPage("all", "token", "52", scope, 1, 20, signal);
    expect(result.items.map(({ id }) => id)).toEqual(["42"]);
    expect(apiClient).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({ signal }));
  });

  it("RN 原生信号已取消时在发送请求前抛出取消错误", async () => {
    const controller = new NativeAbortController();
    controller.abort();
    await expect(fetchOrderPage("all", "token", "52", "accept", 1, 20, controller.signal as AbortSignal))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(apiClient).not.toHaveBeenCalled();
  });

  it.each(["place", "accept"] as const)("%s 请求过程中取消时丢弃返回结果", async (scope) => {
    const controller = new NativeAbortController();
    vi.mocked(apiClient).mockImplementation(async () => {
      controller.abort();
      return { code: "SUCCESS", data: { records: [raw], totalPages: 2 } };
    });
    await expect(fetchOrderPage("all", "token", "52", scope, 1, 20, controller.signal as AbortSignal))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(apiClient).toHaveBeenCalledTimes(1);
  });

  it("仅接单查询启用副陪，保留状态筛选", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { records: [raw], total: 1 } });
    await fetchOrderPage("completed", "token", "52", "accept");
    expect(apiClient).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
      body: { page: 1, pageSize: 20, action: { receiverUserId: 52, includeSecondaryCompanion: true, orderQryStatus: "FINISHED" } },
    }));
    await fetchOrderPage("all", "token", "10", "place");
    expect(apiClient).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
      body: { page: 1, pageSize: 20, action: { buyerUserId: 10 } },
    }));
  });

  it("跨过空页并补齐短页，下一次从实际下一页继续", async () => {
    const response = (records: unknown[]) => ({ code: "SUCCESS", data: { records, total: 10 } });
    vi.mocked(apiClient)
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([{ ...raw, id: 41 }]))
      .mockResolvedValueOnce(response([raw]))
      .mockResolvedValueOnce(response([{ ...raw, id: 43 }, { ...raw, id: 44 }]));
    const first = await fetchOrderPage("all", "token", "52", "accept", 1, 2);
    expect(first.items.map(({ id }) => id)).toEqual(["41", "42"]);
    expect(first.nextPage).toBe(4);
    const second = await fetchOrderPage("all", "token", "52", "accept", first.nextPage, 2);
    expect(second.items.map(({ id }) => id)).toEqual(["43", "44"]);
    expect(apiClient).toHaveBeenCalledTimes(4);
    expect(vi.mocked(apiClient).mock.calls.map(([, options]) => (options?.body as { page: number }).page)).toEqual([1, 2, 3, 4]);
  });

  it.each([
    { totalPages: 2 },
    { pages: 2 },
    { total: 4 },
  ])("空页按元数据 %j 到末页后结束", async (metadata) => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { records: [], ...metadata } });
    const result = await fetchOrderPage("all", "token", "52", "accept", 1, 2);
    expect(result).toEqual({ items: [], hasMore: false, nextPage: undefined });
    expect(apiClient).toHaveBeenCalledTimes(2);
  });

  it("没有分页元数据的空数组直接结束", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: [] });
    expect((await fetchOrderPage("all", "token", "52", "accept")).hasMore).toBe(false);
    expect(apiClient).toHaveBeenCalledTimes(1);
  });

  it("切换标签取消请求后停止补页", async () => {
    const controller = new AbortController();
    vi.mocked(apiClient).mockImplementation(async () => {
      controller.abort();
      return { code: "SUCCESS", data: { records: [], totalPages: 3 } };
    });
    await expect(fetchOrderPage("all", "token", "52", "accept", 1, 2, controller.signal)).rejects.toThrow();
    expect(apiClient).toHaveBeenCalledTimes(1);
  });

  it("补页失败向上抛出，重试不会跳过失败页", async () => {
    vi.mocked(apiClient)
      .mockResolvedValueOnce({ code: "SUCCESS", data: { records: [], totalPages: 2 } })
      .mockResolvedValueOnce({ code: "FAIL", info: "查询失败" });
    await expect(fetchOrderPage("all", "token", "52", "accept")).rejects.toThrow("查询失败");
  });
});
