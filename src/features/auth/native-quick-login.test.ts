import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CarrierAuthResult } from "../../../modules/carrier-auth";

const mocks = vi.hoisted(() => ({
  available: true,
  native: {
    checkLoginAvailableAsync: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
    authorizeAsync: vi.fn<(...args: unknown[]) => Promise<CarrierAuthResult>>(),
    cancelAsync: vi.fn<() => Promise<void>>(),
  },
}));

vi.mock("../../../modules/carrier-auth", () => ({
  get default() {
    return mocks.available ? mocks.native : null;
  },
}));

const tokens = { jwtToken: "jwt", accessToken: "access" };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function loadProvider(onAuthPageClosed?: () => void) {
  const { createNativeQuickLoginProvider } = await import(
    "../../../packages/sso-sdk/src/native-quick-login"
  );
  return createNativeQuickLoginProvider("sdk-key", { onAuthPageClosed });
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.available = true;
  mocks.native.cancelAsync.mockResolvedValue();
  mocks.native.checkLoginAvailableAsync.mockResolvedValue(true);
  mocks.native.authorizeAsync.mockResolvedValue({ spToken: "carrier-token" });
});

describe("原生号码认证适配", () => {
  it("向环境检查和授权传递登录凭据与平台 SDK key", async () => {
    const provider = await loadProvider();

    await expect(provider.checkLoginAvailable(tokens)).resolves.toBe(true);
    await expect(provider.getLoginToken(tokens)).resolves.toEqual({ spToken: "carrier-token" });

    expect(mocks.native.checkLoginAvailableAsync).toHaveBeenCalledWith(tokens, "sdk-key");
    expect(mocks.native.authorizeAsync).toHaveBeenCalledWith(tokens, "sdk-key");
    expect(mocks.native.cancelAsync).toHaveBeenCalledOnce();
  });

  it("缺少原生模块时允许其它登录方式，并给出授权不可用提示", async () => {
    mocks.available = false;
    const provider = await loadProvider();

    await expect(provider.checkLoginAvailable(tokens)).resolves.toBe(false);
    await expect(provider.getLoginToken(tokens)).rejects.toThrow("development build");
    await expect(provider.cancel?.()).resolves.toBeUndefined();
    expect(mocks.native.authorizeAsync).not.toHaveBeenCalled();
  });

  it.each([
    ["USER_SWITCHED", "switch"],
    ["USER_EXITED", "exit"],
    ["USER_CANCELLED", "exit"],
  ])("将 %s 转换为页面可处理的取消结果", async (code, reason) => {
    const onClosed = vi.fn();
    mocks.native.authorizeAsync.mockRejectedValue({ code });
    const provider = await loadProvider(onClosed);

    await expect(provider.getLoginToken(tokens)).resolves.toEqual({ cancelled: reason });
    expect(onClosed).toHaveBeenCalledOnce();
  });

  it("保留 SDK 失败，避免把认证错误误判为用户取消", async () => {
    const error = Object.assign(new Error("认证失败"), { code: "AUTHORIZATION_FAILED" });
    const onClosed = vi.fn();
    mocks.native.authorizeAsync.mockRejectedValue(error);
    const provider = await loadProvider(onClosed);

    await expect(provider.getLoginToken(tokens)).rejects.toBe(error);
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("多个 provider 并发授权只展示一次原生页面，并向所有调用者返回结果", async () => {
    const pending = deferred<CarrierAuthResult>();
    mocks.native.authorizeAsync.mockReturnValue(pending.promise);
    const first = await loadProvider();
    const second = await loadProvider();
    const results = Promise.all([first.getLoginToken(tokens), second.getLoginToken(tokens)]);

    await vi.waitFor(() => expect(mocks.native.authorizeAsync).toHaveBeenCalledOnce());
    pending.resolve({ spToken: "shared-token" });

    await expect(results).resolves.toEqual([
      { spToken: "shared-token" },
      { spToken: "shared-token" },
    ]);
    expect(mocks.native.cancelAsync).toHaveBeenCalledOnce();
  });

  it("授权过程中不发起会覆盖 SDK 监听器的环境检查", async () => {
    const pending = deferred<CarrierAuthResult>();
    mocks.native.authorizeAsync.mockReturnValue(pending.promise);
    const provider = await loadProvider();
    const result = provider.getLoginToken(tokens);

    await expect(provider.checkLoginAvailable(tokens)).resolves.toBe(false);
    expect(mocks.native.checkLoginAvailableAsync).not.toHaveBeenCalled();
    pending.resolve({ spToken: "token" });
    await result;
  });

  it("并发取消后结束所有等待，并允许再次进入授权页", async () => {
    const pending = deferred<CarrierAuthResult>();
    mocks.native.authorizeAsync.mockReturnValueOnce(pending.promise);
    const onClosed = vi.fn();
    const provider = await loadProvider(onClosed);
    const results = Promise.all([provider.getLoginToken(tokens), provider.getLoginToken(tokens)]);

    await vi.waitFor(() => expect(mocks.native.authorizeAsync).toHaveBeenCalledOnce());
    pending.reject({ code: "USER_EXITED" });

    await expect(results).resolves.toEqual([{ cancelled: "exit" }, { cancelled: "exit" }]);
    expect(onClosed).toHaveBeenCalledTimes(2);
    await expect(provider.getLoginToken(tokens)).resolves.toEqual({ spToken: "carrier-token" });
    expect(mocks.native.authorizeAsync).toHaveBeenCalledTimes(2);
  });

  it("清理残留页面失败时仍允许发起新的授权", async () => {
    mocks.native.cancelAsync.mockRejectedValueOnce(new Error("清理失败"));
    const provider = await loadProvider();

    await expect(provider.getLoginToken(tokens)).resolves.toEqual({ spToken: "carrier-token" });
  });

  it("主动取消调用原生取消接口", async () => {
    const provider = await loadProvider();

    await provider.cancel?.();
    expect(mocks.native.cancelAsync).toHaveBeenCalledOnce();
  });
});
