import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  post: vi.fn(), get: vi.fn(), set: vi.fn(),
  info: vi.fn(), oaid: vi.fn(), androidId: vi.fn(), ua: vi.fn(), channel: vi.fn(),
  env: { environment: "development" }, warn: vi.fn(),
}));
vi.mock("axios", () => ({ default: { post: mocks.post }, isAxiosError: (error: unknown) => Boolean((error as { isAxiosError?: boolean })?.isAxiosError) }));
vi.mock("@/core/config/env", () => ({ env: mocks.env }));
vi.mock("@/core/storage/storage", () => ({ storage: { get: mocks.get, set: mocks.set } }));
vi.mock("@/core/logging/logger", () => ({ logger: { debug: vi.fn(), warn: mocks.warn } }));
vi.mock("@/core/network/device-headers", () => ({ getDeviceHeaders: () => ({}) }));
vi.mock("../../../modules/expo-app-toolkit", () => ({ default: {
  getAttributionAppInfo: mocks.info, getOAID: mocks.oaid,
  getAndroidId: mocks.androidId, getWebViewUserAgent: mocks.ua, getPzChannel: mocks.channel,
} }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.env.environment = "development";
  mocks.get.mockResolvedValue(null);
  mocks.set.mockResolvedValue(undefined);
  mocks.info.mockResolvedValue({ packageName: "com.example", versionCode: 123, versionName: "1.2.3", firstInstallTime: 123456 });
  mocks.channel.mockResolvedValue("store");
  mocks.oaid.mockResolvedValue("oaid-value");
  mocks.androidId.mockResolvedValue("android-id");
  mocks.ua.mockResolvedValue("webview-ua");
  mocks.post.mockResolvedValue({ data: { success: true } });
});

describe("Android 激活归因", () => {
  it("发送设备信息到测试环境，成功后记录日期并合并并发调用", async () => {
    const { reportActivation } = await import("./activation.android");
    const before = Date.now();
    reportActivation();
    reportActivation();
    await vi.waitFor(() => expect(mocks.set).toHaveBeenCalledOnce());
    expect(mocks.post).toHaveBeenCalledOnce();
    const [url, body, options] = mocks.post.mock.calls[0];
    expect(url).toBe("http://api.yingbowl.com/api/app-client/v2/user/public/attributionReportV2");
    expect(JSON.parse(body)).toMatchObject({ appCode: "PZDJ", callbackType: 0, apkType: 0, channelSource: "store", oaid: "oaid-value", androidId: "android-id", ua: "webview-ua", firstInstallTime: 123456, packageName: "com.example", versionCode: 123 });
    expect(typeof JSON.parse(body).eventTime).toBe("number");
    expect(JSON.parse(body).eventTime).toBeGreaterThanOrEqual(before);
    expect(JSON.parse(body).eventTime).toBeLessThanOrEqual(Date.now());
    expect(options.headers.Sign).toMatch(/^[a-f0-9]{32}$/);
    expect(options.headers).toMatchObject({ oaid: "oaid-value", androidId: "android-id", ua: "webview-ua" });
  });

  it("当天已经成功上报则跳过", async () => {
    const date = new Date();
    mocks.get.mockResolvedValue(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`);
    const { reportActivation } = await import("./activation.android");
    reportActivation();
    await vi.waitFor(() => expect(mocks.get).toHaveBeenCalledOnce());
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("渠道读取失败时仍上报并省略渠道", async () => {
    mocks.channel.mockRejectedValue(new Error("unavailable"));
    const { reportActivation } = await import("./activation.android");
    reportActivation();
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledOnce());
    const body = JSON.parse(mocks.post.mock.calls[0][1]);
    expect(body).not.toHaveProperty("channelSource");
    expect(body.packageName).toBe("com.example");
  });

  it("生产环境请求失败时不记录日期，并可在下次重试", async () => {
    mocks.env.environment = "production";
    mocks.post.mockResolvedValueOnce({ data: { success: false } }).mockResolvedValueOnce({ data: { success: true } });
    const { reportActivation } = await import("./activation.android");
    reportActivation();
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledOnce());
    await vi.waitFor(() => { reportActivation(); expect(mocks.post).toHaveBeenCalledTimes(2); });
    await vi.waitFor(() => expect(mocks.set).toHaveBeenCalledOnce());
    expect(mocks.post.mock.calls[0][0]).toMatch(/^https:\/\/api\.pzds\.com\//);
  });

  it("记录网络失败阶段和状态码", async () => {
    mocks.post.mockRejectedValue(Object.assign(new Error("failed"), { isAxiosError: true, code: "ERR_NETWORK", response: { status: 403 } }));
    const { reportActivation } = await import("./activation.android");
    reportActivation();
    await vi.waitFor(() => expect(mocks.warn).toHaveBeenCalledWith("attribution.activation_failed", {
      stage: "request", errorType: "Error", errorCode: "ERR_NETWORK", status: 403,
    }));
  });
});
