import { beforeEach, describe, expect, it, vi } from "vitest";
import { completeClientLogin } from "./client-auth-flow";
import type { SsoToken } from "@esports/sso-sdk";

const mocks = vi.hoisted(() => ({
  exchangeIdToken: vi.fn(), fetchCurrentUser: vi.fn(), saveAuthSession: vi.fn(), track: vi.fn(),
}));
vi.mock("./client-auth.api", () => ({ clientAuthApi: mocks }));
vi.mock("./session-persistence", () => ({ saveAuthSession: mocks.saveAuthSession }));
vi.mock("./api/companion.api", () => ({ fetchUserDetail: vi.fn() }));
vi.mock("@/core/logging/logger", () => ({ logger: { debug: vi.fn(), warn: vi.fn() } }));
vi.mock("@/core/tracking/tracker", () => ({ tracker: { track: mocks.track } }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.exchangeIdToken.mockResolvedValue({ token: "business-token", register: false });
  mocks.fetchCurrentUser.mockResolvedValue({ id: 12, nickname: "user", headImage: "" });
  mocks.saveAuthSession.mockResolvedValue(undefined);
});

describe("登录完成埋点", () => {
  const ssoToken = { id_token: "sso-token" } as SsoToken;
  it.each(["SMS_CODE", "PASSWORD", "ONE_CLICK_LOGIN"])("%s 会话保存并更新后才上报", async (way) => {
    const setSession = vi.fn();
    mocks.track.mockImplementation(() => {
      expect(mocks.saveAuthSession).toHaveBeenCalledOnce();
      expect(setSession).toHaveBeenCalledOnce();
    });
    await completeClientLogin(ssoToken, way, setSession);
    expect(mocks.track).toHaveBeenCalledExactlyOnceWith("custom", "login_success", { registerWay: way });
  });
  it("仅后端明确标记新注册才额外上报注册成功", async () => {
    mocks.exchangeIdToken.mockResolvedValue({ token: "business-token", register: true });
    await completeClientLogin(ssoToken, "SMS_CODE", vi.fn());
    expect(mocks.track.mock.calls).toEqual([
      ["custom", "login_success", { registerWay: "SMS_CODE" }],
      ["custom", "register_success", { registerWay: "SMS_CODE" }],
    ]);
  });
  it.each(["exchangeIdToken", "fetchCurrentUser", "saveAuthSession"] as const)("%s 失败不上报", async (step) => {
    mocks[step].mockRejectedValue(new Error("failed"));
    await expect(completeClientLogin(ssoToken, "SMS_CODE", vi.fn())).rejects.toThrow("failed");
    expect(mocks.track).not.toHaveBeenCalled();
  });
});
