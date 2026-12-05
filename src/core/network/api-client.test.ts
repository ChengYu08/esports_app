import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "./api-client";

const { requestApiV4, ApiV4ProxyError } = vi.hoisted(() => {
  class MockApiV4ProxyError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code?: string,
    ) {
      super(message);
    }
  }
  return {
    requestApiV4: vi.fn(),
    ApiV4ProxyError: MockApiV4ProxyError,
  };
});

vi.mock("./api-v4-proxy", () => ({
  requestApiV4,
  ApiV4ProxyError,
}));
vi.mock("@/core/config/env", () => ({
  env: {
    apiBaseUrl: "https://example.invalid",
    apiV4ProxyBaseUrl: "https://proxy.example.invalid",
    apiV4ProxyKeyId: "test",
    apiV4ProxyKeySecret: "test-secret-that-is-longer-than-32-bytes",
    referer: "https://example.invalid",
    ssoClientAppId: "dianjing-ios",
  },
}));
vi.mock("@/core/logging/logger", () => ({
  logger: { debug: vi.fn(), warn: vi.fn() },
}));

beforeEach(() => {
  requestApiV4.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("业务请求通过 API v4 中转", () => {
  it("发送原始业务路径、token 和 body 到 api_base 服务", async () => {
    requestApiV4.mockResolvedValue({
      status: 200,
      data: { code: "SUCCESS", data: { id: 7 } },
    });

    await expect(
      apiClient("/client/v1/user/detail?id=7", {
        method: "POST",
        token: "business-token",
        body: { refresh: true },
      }),
    ).resolves.toEqual({ code: "SUCCESS", data: { id: 7 } });

    expect(requestApiV4).toHaveBeenCalledWith(
      expect.objectContaining({
        service: "api_base",
        path: "/client/v1/user/detail?id=7",
        verb: "POST",
        headers: expect.objectContaining({ token: "business-token" }),
        body: { refresh: true },
        meta: { platform: "dianjing-ios" },
      }),
      { timeoutMs: undefined, signal: undefined },
    );
  });

  it.each(["fetch failed", "request timed out"])(
    "%s 时返回可展示的网络错误并保留 15 秒默认超时",
    async (message) => {
      requestApiV4.mockImplementationOnce((_request, options) => {
        expect(options.timeoutMs).toBe(15_000);
        throw new Error(message);
      });

      await expect(apiClient("/client/v1/test")).rejects.toMatchObject({
        status: 0,
        message: "网络连接失败，请检查网络后重试",
      });
    },
  );

  it("主动取消时保留取消异常，不转换成网络失败", async () => {
    const controller = new AbortController();
    controller.abort();
    const cancellation = new Error("aborted");
    requestApiV4.mockRejectedValueOnce(cancellation);

    await expect(
      apiClient("/client/v1/test", { signal: controller.signal }),
    ).rejects.toBe(cancellation);
  });

  it("将加密中转协议错误转换为业务 API 错误", async () => {
    requestApiV4.mockRejectedValueOnce(
      new ApiV4ProxyError("V4 中转不可用", 503, "UNAVAILABLE"),
    );

    await expect(apiClient("/client/v1/test")).rejects.toMatchObject({
      status: 503,
      code: "UNAVAILABLE",
      message: "V4 中转不可用",
    });
  });
});
