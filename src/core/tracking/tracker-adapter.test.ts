import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAndroidId: vi.fn(), getOAID: vi.fn(), cached: "", oaid: "", userId: "u1" }));
vi.mock("@esports/auth", () => ({ useAuthStore: { getState: () => ({ user: { id: mocks.userId } }) } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.2.3" } } }));
vi.mock("expo-device", () => ({ brand: "brand", modelName: "model" }));
vi.mock("../../../modules/expo-app-toolkit", () => ({ default: mocks }));
vi.mock("@/core/network/device-headers", () => ({ getDeviceHeaders: () => ({ androidId: mocks.cached, oaid: mocks.oaid }) }));
vi.mock("@/core/config/env", () => ({ env: { referer: "https://referer.invalid/" } }));
vi.mock("@/core/logging/logger", () => ({ logger: { debug: vi.fn() } }));
vi.mock("./tracking-config.android", () => ({ trackingConfig: { baseUrl: "https://tracking.invalid", debug: false } }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.cached = "";
  mocks.oaid = "";
  mocks.getAndroidId.mockResolvedValue("native-android-id");
});

it("复用设备信息缓存中的 OAID 和业务 Referer", async () => {
  mocks.oaid = "cached-oaid";
  const request = vi.fn().mockResolvedValue({ status: 200 });
  vi.stubGlobal("fetch", request);
  try {
    const { tracker } = await import("./tracker.android");
    tracker.init();
    tracker.visitPage("/");
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(request.mock.calls[0][1].headers).toMatchObject({ Referer: "https://referer.invalid/", oaid: "cached-oaid", deviceId: "native-android-id" });
    expect(mocks.getOAID).not.toHaveBeenCalled();
    tracker.destroy();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("失败后继续发送并重试，成功后缓存 AndroidId", async () => {
  mocks.getAndroidId.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue("native-android-id");
  const request = vi.fn().mockResolvedValue({ status: 200 });
  vi.stubGlobal("fetch", request);
  try {
    const { tracker } = await import("./tracker.android");
    tracker.init();
    tracker.visitPage("/");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(request.mock.calls[0][1].headers.deviceId).toBe("");
    tracker.visitPage("/mine");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    tracker.visitPage("/other");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    expect(request.mock.calls.slice(1).map(([, options]) => options.headers.deviceId)).toEqual(["native-android-id", "native-android-id"]);
    expect(mocks.getAndroidId).toHaveBeenCalledTimes(2);
    tracker.destroy();
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each(["", "cached-android-id"])("deviceId 只来自 AndroidId，缓存为 %s", async (cached) => {
  mocks.cached = cached;
  const request = vi.fn().mockResolvedValue({ status: 200 });
  vi.stubGlobal("fetch", request);
  try {
    const { tracker } = await import("./tracker.android");
    tracker.init();
    tracker.visitPage("/");
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(request.mock.calls[0][1].headers.deviceId).toBe(cached || "native-android-id");
    expect(mocks.getAndroidId).toHaveBeenCalledTimes(cached ? 0 : 1);
    expect(mocks.getOAID).not.toHaveBeenCalled();
    tracker.destroy();
  } finally {
    vi.unstubAllGlobals();
  }
});
