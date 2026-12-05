import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SsoClient } from "../../../packages/sso-sdk/src/client";
import {
  decryptApiV4Envelope,
  encryptApiV4Envelope,
  ssoApiV4Transport,
} from "@/core/network/api-v4-proxy";

vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: vi.fn(async (byteCount: number) =>
    Uint8Array.from({ length: byteCount }, (_, index) => index + 1),
  ),
}));
vi.mock("@/core/config/env", () => ({
  env: {
    apiV4ProxyBaseUrl: "https://proxy.example.invalid",
    apiV4ProxyKeyId: "test",
    apiV4ProxyKeySecret: "synthetic-v4-test-key-with-at-least-thirty-two-bytes",
  },
}));

const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.stubGlobal("fetch", originalFetch);
  vi.restoreAllMocks();
});

describe("SSO 经 V4 中转换取登录 token", () => {
  it("从中转响应读取 OAuth token，避免把成功消息 ok 当作错误", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (_input, init) => {
      const requestEnvelope = JSON.parse(String(init?.body));
      const request = (await decryptApiV4Envelope(
        requestEnvelope,
        "request",
      )) as { path: string };
      const isAuthToken = request.path.startsWith(
        "/api/auth/public/ali/h5/one-key/auth-token",
      );
      const result = request.path.startsWith("/api/server/time")
        ? Date.now()
        : isAuthToken
          ? { jwtToken: "jwt-token", accessToken: "provider-access-token" }
          : {
              access_token: "access-token",
              id_token: "id-token",
              refresh_token: "refresh-token",
            };
      const responseEnvelope = await encryptApiV4Envelope(
        {
          status: 200,
          code: isAuthToken ? "SUCCESS" : 200,
          message: "ok",
          result,
          success: true,
        },
        "response",
        { requestId: requestEnvelope.requestId },
      );
      return new Response(JSON.stringify(responseEnvelope), { status: 200 });
    });

    const client = new SsoClient({
      clientAppId: "test",
      clientSecret: "test",
      sourceType: "dianjing-android",
      requestTransport: ssoApiV4Transport,
    });

    await expect(
      client.authorizeQuickLogin({
        checkLoginAvailable: async () => true,
        getLoginToken: async () => ({ spToken: "carrier-token" }),
      }),
    ).resolves.toMatchObject({
      access_token: "access-token",
      id_token: "id-token",
      refresh_token: "refresh-token",
    });
  });
});
