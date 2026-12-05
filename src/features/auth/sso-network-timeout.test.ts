import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SsoClient } from "../../../packages/sso-sdk/src/client";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function createClient(
  requestTransport: NonNullable<ConstructorParameters<typeof SsoClient>[0]["requestTransport"]>,
  timeoutMs = 15_000,
) {
  return new SsoClient({
    clientAppId: "test",
    clientSecret: "test",
    sourceType: "dianjing-ios",
    requestTransport,
    timeoutMs,
  });
}

describe("登录前时间同步的网络超时", () => {
  it("SSO 服务器时间和业务请求都通过注入的中转传输", async () => {
    const requestTransport = vi
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        data: { data: Date.now() + 1000 },
      })
      .mockResolvedValueOnce({ status: 200, data: { code: "SUCCESS" } });
    const client = createClient(requestTransport);

    await client.getSmsCode("13800000000");

    expect(requestTransport).toHaveBeenCalledTimes(2);
    expect(requestTransport).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: "/api/server/time",
        method: "GET",
        meta: { platform: "dianjing-ios" },
      }),
    );
    expect(requestTransport).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: "/api/auth/public/common/sms",
        method: "POST",
        data: {
          phone: "13800000000",
          smsTemplate: "LOGIN",
          sourceType: "dianjing-ios",
        },
        meta: { platform: "dianjing-ios" },
      }),
    );
  });

  it("同步成功后复用时间偏移，并清理超时定时器", async () => {
    const requestTransport = vi
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        data: { data: Date.now() + 1000 },
      })
      .mockResolvedValue({ status: 200, data: { code: "SUCCESS" } });
    const client = createClient(requestTransport);

    await Promise.all([client.request("/test"), client.request("/test")]);

    expect(requestTransport).toHaveBeenCalledTimes(3);
    expect(requestTransport.mock.calls[0][0].signal?.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("时间同步中转请求不返回时，超时后继续业务请求", async () => {
    const pending = new Promise<{ status: number; data: unknown }>(() => {});
    const requestTransport = vi.fn((request: { path: string; signal?: AbortSignal }) => {
      if (request.path === "/api/server/time") {
        return pending;
      }
      return Promise.resolve({ status: 200, data: { code: "SUCCESS" } });
    });
    const client = createClient(requestTransport, 100);
    let settled = false;
    const result = client.request("/test").then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(101);

    expect(settled).toBe(true);
    expect(requestTransport.mock.calls[0][0].signal?.aborted).toBe(true);
    await result;
    await client.request("/test");
    expect(requestTransport).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
