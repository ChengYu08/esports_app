import { describe, expect, it, vi } from "vitest";

import module from "../../../modules/carrier-auth/src/CarrierAuthModule.web";

const registration = vi.hoisted(() => ({ name: "", instance: null as unknown }));

vi.mock("expo", () => ({
  NativeModule: class {},
  registerWebModule: (Module: new () => unknown, name: string) => {
    registration.name = name;
    registration.instance = new Module();
    return registration.instance;
  },
  requireNativeModule: () => registration.instance,
}));

describe("Web 号码认证降级", () => {
  const tokens = { jwtToken: "jwt", accessToken: "access" };

  it("注册统一的桥接名称", () => {
    expect(registration.name).toBe("CarrierAuth");
  });

  it("环境不可用、授权给出提示、取消安全结束", async () => {
    await expect(module.checkLoginAvailableAsync(tokens, "key")).resolves.toBe(false);
    await expect(module.authorizeAsync(tokens, "key")).rejects.toThrow("仅支持 Android/iOS");
    await expect(module.cancelAsync()).resolves.toBeUndefined();
  });
});
