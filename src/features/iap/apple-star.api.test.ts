import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createPurchaseIntent,
  fetchIapLedgerContext,
  fetchIapProducts,
  fetchIapTransactionStatus,
  submitIapTransactions,
} from "./apple-star.api";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/core/network/api-client", () => ({ apiClient: request }));

const scope = { appCode: "pzdj.ios", environment: "SANDBOX" as const };

describe("多 App 苹果支付接口契约", () => {
  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue({ code: "SUCCESS", data: [] });
  });

  it.each(["SANDBOX", "PRODUCTION"] as const)("按 App 读取 %s 可售档位", async (environment) => {
    await fetchIapProducts("token", { ...scope, environment });
    expect(request).toHaveBeenCalledWith(
      `/client/v1/iap/apps/pzdj.ios/products?environment=${environment}`,
      { method: "GET", token: "token" },
    );
  });

  it("购买意图和交易上报通过查询参数传递 Apple 环境", async () => {
    const payload = { productId: "stars.60", clientRequestId: "request-1" };
    await createPurchaseIntent(payload, "token", scope);
    await submitIapTransactions(["signed-jws"], "token", scope);
    expect(request).toHaveBeenNthCalledWith(1,
      "/client/v1/iap/apps/pzdj.ios/purchase-intents?environment=SANDBOX",
      { method: "POST", token: "token", body: payload },
    );
    expect(request).toHaveBeenNthCalledWith(2,
      "/client/v1/iap/apps/pzdj.ios/transactions?environment=SANDBOX",
      { method: "POST", token: "token", body: { transactions: [{ jws: "signed-jws" }] } },
    );
  });

  it("超出安全整数的 paymentId 原样用于查单和响应", async () => {
    const paymentId = "9223372036854775807";
    const data = { paymentId, appleTransactionId: "apple-1", status: "DELIVERED" };
    request.mockResolvedValue({ code: "SUCCESS", data });
    expect(await fetchIapTransactionStatus(paymentId, "token", scope)).toEqual(data);
    expect(request).toHaveBeenCalledWith(
      `/client/v1/iap/apps/pzdj.ios/transactions/${paymentId}?environment=SANDBOX`,
      { method: "GET", token: "token" },
    );
  });

  it("账本上下文只传订单号，账本环境由服务端决定", async () => {
    await fetchIapLedgerContext("token", "9007199254740993");
    expect(request).toHaveBeenCalledWith(
      "/client/v1/iap/context?orderId=9007199254740993",
      { method: "GET", token: "token" },
    );
  });

  it("未配置 App 编码时不向旧接口或空 App 路由发请求", async () => {
    await expect(fetchIapProducts("token", { ...scope, appCode: "" })).rejects.toThrow("暂不可用");
    expect(request).not.toHaveBeenCalled();
  });

  it("业务拒绝和缺少结果均不能被当作成功", async () => {
    request.mockResolvedValueOnce({ code: "FAIL", info: "登录 App 与支付 App 不一致" });
    await expect(fetchIapProducts("token", scope)).rejects.toThrow("登录 App 与支付 App 不一致");
    request.mockResolvedValueOnce({ code: "SUCCESS" });
    await expect(submitIapTransactions(["jws"], "token", scope)).rejects.toThrow("苹果交易上报失败");
  });
});
