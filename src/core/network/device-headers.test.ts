import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  platform: { OS: "android" },
  getOAID: vi.fn(),
  getAndroidId: vi.fn(),
  getWebViewUserAgent: vi.fn(),
}));
vi.mock("react-native", () => ({ Platform: mocks.platform }));
vi.mock("../../../modules/expo-app-toolkit", () => ({ default: mocks }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.platform.OS = "android";
});

describe("业务请求设备头", () => {
  it("同意后异步获取，OAID 未就绪时不阻塞其他字段", async () => {
    let resolveOaid!: (value: string) => void;
    mocks.getOAID.mockReturnValue(new Promise<string>((resolve) => { resolveOaid = resolve; }));
    mocks.getAndroidId.mockResolvedValue("device-id");
    mocks.getWebViewUserAgent.mockResolvedValue("webview-ua");
    const { initializeDeviceHeaders, getDeviceHeaders } = await import("./device-headers");
    expect(getDeviceHeaders()).toEqual({});
    initializeDeviceHeaders();
    initializeDeviceHeaders();
    expect(getDeviceHeaders()).toEqual({});
    await vi.waitFor(() => expect(getDeviceHeaders()).toEqual({ androidId: "device-id", ua: "webview-ua" }));
    resolveOaid("oaid-value");
    await vi.waitFor(() => expect(getDeviceHeaders().oaid).toBe("oaid-value"));
    expect(mocks.getOAID).toHaveBeenCalledTimes(1);
  });

  it("空值、非法 UA 和获取失败时省略对应头", async () => {
    mocks.getOAID.mockRejectedValue(new Error("unavailable"));
    mocks.getAndroidId.mockResolvedValue("");
    mocks.getWebViewUserAgent.mockResolvedValue("bad\nua");
    const { initializeDeviceHeaders, getDeviceHeaders } = await import("./device-headers");
    initializeDeviceHeaders();
    await vi.waitFor(() => expect(mocks.getOAID).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(getDeviceHeaders()).toEqual({});
  });

  it("非 Android 平台不读取设备信息", async () => {
    mocks.platform.OS = "ios";
    const { initializeDeviceHeaders, getDeviceHeaders } = await import("./device-headers");
    initializeDeviceHeaders();
    expect(getDeviceHeaders()).toEqual({});
    expect(mocks.getOAID).not.toHaveBeenCalled();
    expect(mocks.getAndroidId).not.toHaveBeenCalled();
    expect(mocks.getWebViewUserAgent).not.toHaveBeenCalled();
  });

  it("Android ID 获取失败不影响 UA 获取", async () => {
    mocks.getOAID.mockResolvedValue("");
    mocks.getAndroidId.mockRejectedValue(new Error("unavailable"));
    mocks.getWebViewUserAgent.mockResolvedValue("webview-ua");
    const { initializeDeviceHeaders, getDeviceHeaders } = await import("./device-headers");
    initializeDeviceHeaders();
    await vi.waitFor(() => expect(getDeviceHeaders()).toEqual({ ua: "webview-ua" }));
  });
});
