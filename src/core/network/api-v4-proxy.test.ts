import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Crypto from "expo-crypto";

import {
  decryptApiV4Envelope,
  encryptApiV4Envelope,
  requestApiV4,
} from "./api-v4-proxy";

const { platform } = vi.hoisted(() => ({ platform: { OS: "ios" } }));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: vi.fn(async (byteCount: number) =>
    Uint8Array.from({ length: byteCount }, (_, index) => index + 1),
  ),
}));
vi.mock("@/core/config/env", () => ({
  env: {
    apiV4ProxyBaseUrl: "https://proxy.example.invalid",
    apiV4ProxyKeyId: "new",
    apiV4ProxyKeySecret: "synthetic-v4-new-key-with-at-least-thirty-two-bytes",
  },
}));

const originalFetch = globalThis.fetch;

beforeEach(() => {
  platform.OS = "ios";
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.stubGlobal("fetch", originalFetch);
  vi.restoreAllMocks();
});

describe("Go api/v4 协议客户端", () => {
  it("与 Go 仓库的原 Node V4 请求黄金向量一致", async () => {
    vi.mocked(Crypto.getRandomBytesAsync).mockResolvedValueOnce(
      new Uint8Array(60).fill(17),
    );
    const value = {
      service: "api_base",
      path: "/client/v1/items",
      verb: "GET",
      query: { b: 2, a: ["x", "y"] },
      meta: { platform: "ios" },
    };

    await expect(
      encryptApiV4Envelope(value, "request", {
        requestId: "golden-v4-0-request",
        timestamp: 1_735_689_600_123,
      }),
    ).resolves.toEqual({
      protocol: "v4",
      keyId: "new",
      requestId: "golden-v4-0-request",
      timestamp: 1_735_689_600_123,
      salt: "ERERERERERERERERERERERERERERERERERERERERERE",
      nonce: "ERERERERERERERER",
      ciphertext:
        "WmjO2olMRqD6Uh8JGoJNDrPfzciIPYtWjQTZkN0neJFcECRCTzg678kbxqiD4wibRtS4sJfkua-axDRVMvzuBr58_ZmfSj1sEhv3IAYk2yKwRuk1_O4nEB_lbgJyB6OSXO8Vedut3QN2tQV9sg5JiH15KufI",
      tag: "NmLIlpM-qvuuscqJEsCbvg",
    });
  });

  it.each(["ios", "android"])("%s 外层携带平台头并保留加密业务参数、还原响应", async (os) => {
    platform.OS = os;
    const clientAppId = `dianjing-${os}`;
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockImplementation(async (input, init) => {
      expect(String(input)).toMatch(
        /^https:\/\/proxy\.example\.invalid\/api\/v4\/[a-z]+-[a-z]+-[A-Za-z0-9_-]{8,}$/,
      );
      expect(init?.method).toBe("POST");
      expect(init?.headers).toEqual({
        Accept: "application/json",
        "Content-Type": "application/json",
        platform: os,
      });
      const envelope = JSON.parse(String(init?.body));
      expect(Object.keys(envelope)).toEqual([
        "protocol",
        "keyId",
        "requestId",
        "timestamp",
        "salt",
        "nonce",
        "ciphertext",
        "tag",
      ]);
      const payload = await decryptApiV4Envelope(envelope, "request");
      expect(payload).toEqual({
        service: "api_base",
        path: "/client/v1/user/detail",
        verb: "GET",
        query: { page: ["1", "2"] },
        headers: { token: "business-token", PZPlatform: clientAppId },
        meta: { platform: clientAppId },
      });

      const responseEnvelope = await encryptApiV4Envelope(
        {
          status: 200,
          code: "SUCCESS",
          message: "success",
          result: { userId: 7 },
          requestId: envelope.requestId,
          success: true,
          extensions: { trace: "trace-id" },
        },
        "response",
        { requestId: envelope.requestId },
      );
      return new Response(JSON.stringify(responseEnvelope), { status: 200 });
    });

    const response = await requestApiV4({
      service: "api_base",
      path: "/client/v1/user/detail?page=1&page=2",
      verb: "GET",
      headers: { token: "business-token", PZPlatform: clientAppId },
      meta: { platform: clientAppId },
    });

    expect(response).toEqual({
      status: 200,
      data: {
        trace: "trace-id",
        code: "SUCCESS",
        msg: "success",
        message: "success",
        data: { userId: 7 },
        success: true,
        reqId: expect.any(String),
        requestId: expect.any(String),
      },
    });
  });

  it.each([
    { code: "SUCCESS", success: true, info: "操作成功", requestId: "biz-id" },
    { code: "SUCCESS", success: true, data: { id: "123", auditStatus: 1 } },
    { code: "NOT_LOGIN", success: false, info: "请先登录" },
  ])("还原入驻查询的业务回包 %j", async (business) => {
    vi.mocked(globalThis.fetch).mockImplementationOnce(async (_url, init) => {
      const { requestId } = JSON.parse(String(init?.body));
      const envelope = await encryptApiV4Envelope(
        { status: 200, code: 200, message: "ok", result: business, success: true },
        "response",
        { requestId },
      );
      return new Response(JSON.stringify(envelope));
    });

    const response = await requestApiV4({
      service: "api_base",
      path: "/client/v1/clubApply/overview",
      verb: "GET",
    });
    expect(response.data).toEqual(business);
  });

  it("为每个中转请求追加由请求 ID 派生的英文词组路径", async () => {
    const firstRandom = Uint8Array.from({ length: 60 }, (_, index) => index + 1);
    const secondRandom = Uint8Array.from(
      { length: 60 },
      (_, index) => index + 61,
    );
    vi.mocked(Crypto.getRandomBytesAsync)
      .mockResolvedValueOnce(firstRandom)
      .mockResolvedValueOnce(secondRandom);
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockImplementation(async () =>
      new Response(
        JSON.stringify({
          protocol: "v4",
          code: "UNAVAILABLE",
          message: "v4 proxy unavailable",
          requestId: "request-12345678",
        }),
        { status: 503 },
      ),
    );

    const request = {
      service: "api_base" as const,
      path: "/client/v1/items",
      verb: "GET",
    };
    await Promise.all([requestApiV4(request), requestApiV4(request)]);

    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls).toHaveLength(2);
    expect(urls[0]).toMatch(
      /^https:\/\/proxy\.example\.invalid\/api\/v4\/[a-z]+-[a-z]+-[A-Za-z0-9_-]{8,}$/,
    );
    expect(urls[1]).toMatch(
      /^https:\/\/proxy\.example\.invalid\/api\/v4\/[a-z]+-[a-z]+-[A-Za-z0-9_-]{8,}$/,
    );
    expect(urls[0]).not.toBe(urls[1]);
  });

  it("保留后端未加密返回的协议错误，交由调用方按 HTTP 状态处理", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          protocol: "v4",
          code: "UNAVAILABLE",
          message: "v4 proxy unavailable",
          requestId: "request-12345678",
        }),
        { status: 503 },
      ),
    );

    await expect(
      requestApiV4({
        service: "api_auth",
        path: "/api/auth/oauth2/token",
        verb: "POST",
      }),
    ).resolves.toMatchObject({
      status: 503,
      data: { code: "UNAVAILABLE", protocol: "v4" },
    });
  });

  it("拒绝请求 ID 不一致的加密响应", async () => {
    vi.mocked(globalThis.fetch).mockImplementationOnce(async (_input, init) => {
      const requestEnvelope = JSON.parse(String(init?.body));
      const responseEnvelope = await encryptApiV4Envelope(
        { status: 200, result: null },
        "response",
        { requestId: "other-request-id" },
      );
      expect(requestEnvelope.requestId).not.toBe(responseEnvelope.requestId);
      return new Response(JSON.stringify(responseEnvelope), { status: 200 });
    });

    await expect(
      requestApiV4({
        service: "api_base",
        path: "/client/v1/test",
        verb: "GET",
      }),
    ).rejects.toThrow("V4 中转响应请求标识不匹配");
  });
});
