import type { Purchase } from "expo-iap";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { confirmStarTransaction } from "./confirm-star-transaction";

const { submit, query } = vi.hoisted(() => ({ submit: vi.fn(), query: vi.fn() }));
vi.mock("./apple-star.api", () => ({ submitIapTransactions: submit, fetchIapTransactionStatus: query }));

const purchase = {
  id: "apple-1", transactionId: "apple-1", purchaseToken: "jws", environmentIOS: "Sandbox",
} as Purchase;
const pending = { paymentId: "9007199254740993", appleTransactionId: "apple-1", status: "PENDING", message: "等待核对" };
const delivered = { ...pending, status: "DELIVERED" };
const options = { purchase, token: "token", appCode: "app-ios", isActive: () => true };

describe("苹果到账确认", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    submit.mockReset();
    query.mockReset();
    submit.mockResolvedValue([pending]);
    query.mockResolvedValue(pending);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("历史交易上报和查单都使用该笔交易的 Apple 环境", async () => {
    query.mockResolvedValueOnce(delivered);
    const task = confirmStarTransaction(options);
    await vi.runAllTimersAsync();
    expect(await task).toEqual(delivered);
    expect(submit).toHaveBeenCalledWith(["jws"], "token", { appCode: "app-ios", environment: "SANDBOX" });
    expect(query).toHaveBeenCalledWith("9007199254740993", "token", { appCode: "app-ios", environment: "SANDBOX" });
  });

  it("原生交易缺少环境字段时从原始 JWS 选择环境", async () => {
    submit.mockResolvedValueOnce([delivered]);
    const payload = Buffer.from(JSON.stringify({ environment: "Production" })).toString("base64url");
    const jws = `header.${payload}.signature`;
    const withoutEnvironment = { ...purchase, environmentIOS: undefined, purchaseToken: jws } as Purchase;
    expect(await confirmStarTransaction({ ...options, purchase: withoutEnvironment })).toEqual(delivered);
    expect(submit).toHaveBeenCalledWith([jws], "token", { appCode: "app-ios", environment: "PRODUCTION" });
  });

  it("交易环境未知时保留交易等待补报", async () => {
    const unknown = { ...purchase, environmentIOS: undefined } as Purchase;
    await expect(confirmStarTransaction({ ...options, purchase: unknown })).rejects.toThrow("交易的环境");
    expect(submit).not.toHaveBeenCalled();
  });

  it("已到账的上报响应无需额外查单", async () => {
    submit.mockResolvedValueOnce([delivered]);
    expect(await confirmStarTransaction(options)).toEqual(delivered);
    expect(query).not.toHaveBeenCalled();
  });

  it("处理中只做有限次数查询，绝不转换成已到账", async () => {
    const task = confirmStarTransaction(options);
    await vi.runAllTimersAsync();
    expect((await task)?.status).toBe("PENDING");
    expect(query).toHaveBeenCalledTimes(4);
  });

  it("未登记 paymentId 的交易保留处理中，后续重新上报", async () => {
    const result = { status: "PENDING", message: "Apple 校验暂不可用" };
    submit.mockResolvedValueOnce([result]);
    expect(await confirmStarTransaction(options)).toEqual(result);
    expect(query).not.toHaveBeenCalled();
  });

  it("状态查询网络失败仍返回处理中", async () => {
    query.mockRejectedValueOnce(new Error("网络错误"));
    const task = confirmStarTransaction(options);
    await vi.runAllTimersAsync();
    expect(await task).toEqual(pending);
  });

  it("账号切换或卸载后停止查单并丢弃旧页面结果", async () => {
    let active = true;
    const task = confirmStarTransaction({ ...options, isActive: () => active });
    await vi.advanceTimersByTimeAsync(0);
    active = false;
    await vi.runAllTimersAsync();
    expect(await task).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    { status: "REJECTED", message: "交易被拒绝" },
    { ...delivered, appleTransactionId: "different-transaction" },
    { status: "DELIVERED" },
    undefined,
  ])("拒绝无效、缺失或身份不匹配的响应 %#", async (result) => {
    submit.mockResolvedValueOnce([result]);
    await expect(confirmStarTransaction(options)).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });

  it("查单返回其他 paymentId 时拒绝确认到账", async () => {
    query.mockResolvedValueOnce({ ...delivered, paymentId: "2" });
    const task = expect(confirmStarTransaction(options)).rejects.toThrow("不一致");
    await vi.runAllTimersAsync();
    await task;
  });
});
