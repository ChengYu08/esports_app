import type { Purchase } from "expo-iap";
import { describe, expect, it } from "vitest";

import { getPurchaseEnvironment, getTransactionJws, parseAppleIapEnvironment } from "./apple-star-environment";

describe("Apple 交易环境路由", () => {
  it.each(["Sandbox", "SANDBOX", "sandbox"])("识别沙箱原值 %s", (value) => {
    expect(parseAppleIapEnvironment(value)).toBe("SANDBOX");
  });

  it("识别正式交易", () => {
    expect(parseAppleIapEnvironment("Production")).toBe("PRODUCTION");
  });

  it.each([null, undefined, "Xcode", "LocalTesting", "development", ""])("拒绝不支持的环境 %s", (value) => {
    expect(() => parseAppleIapEnvironment(value)).toThrow();
  });

  it("历史交易从自身的环境字段选择路由", () => {
    expect(getPurchaseEnvironment({ environmentIOS: "Sandbox" } as Purchase)).toBe("SANDBOX");
  });

  it("旧原生模块缺少环境字段时从该笔 JWS 提取路由提示", () => {
    const payload = Buffer.from(JSON.stringify({ environment: "Sandbox", productId: "stars.60" })).toString("base64url");
    expect(getPurchaseEnvironment({ purchaseToken: `header.${payload}.signature` } as Purchase)).toBe("SANDBOX");
  });

  it("损坏或缺少环境的交易保留重试，不默认套用 Production", () => {
    expect(() => getPurchaseEnvironment({ purchaseToken: "invalid" } as Purchase)).toThrow("交易的环境");
    expect(() => getTransactionJws({ purchaseToken: null } as Purchase)).toThrow("交易凭证");
  });
});
