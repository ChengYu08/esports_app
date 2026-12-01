import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAndroidTracker } from "./tracker-core.android";
import { tracker as iosTracker } from "./tracker.ios";

const request = vi.fn();
const config = () => ({
  baseUrl: "https://tracking.invalid/",
  debug: false,
  logInDevelopment: false,
  logEvent: vi.fn(),
  logRequest: vi.fn(),
  getDeviceId: vi.fn().mockResolvedValue("android-id"),
  getUserId: () => "user-a",
  getVersion: () => "1.2.3",
  getBrand: () => "brand",
  getModel: () => "model",
  getReferer: () => "https://example.invalid/",
  getOaid: () => "oaid-value",
});
const flush = async () => {
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  request.mockReset().mockResolvedValue({ status: 200 });
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Android 埋点", () => {
  it("初始化前不上报，页面去重且返回页面保留来源，接受空响应", async () => {
    const tracker = createAndroidTracker(config());
    tracker.visitPage("/ignored");
    tracker.track("custom", "login_success");
    expect(request).not.toHaveBeenCalled();
    tracker.init();
    tracker.init();
    tracker.visitPage("/");
    tracker.visitPage("/");
    tracker.visitPage("/mine");
    tracker.visitPage("/");
    await flush();
    expect(request).toHaveBeenCalledTimes(3);
    const requests = request.mock.calls.map(([, options]) => JSON.parse(options.body));
    expect(requests.map(({ pageUrl, trackParams }) => [pageUrl, trackParams.fromPath]))
      .toEqual([["/", ""], ["/mine", "/"], ["/", "/mine"]]);
    expect(request.mock.calls[0][0]).toBe("https://tracking.invalid/api/monitor/hit");
    expect(request.mock.calls[0][1]).toMatchObject({
      method: "POST", credentials: "omit",
      headers: {
        "Content-Type": "application/json", DJPlatform: "dianjing-android", DJOs: "Android",
        DJId: "user-a", DJVersion: "1.2.3", deviceId: "android-id", brand: "brand", model: "model", Referer: "https://example.invalid/", oaid: "oaid-value",
      },
    });
    expect(request.mock.calls[0][1].headers.DJTimestamp).toBe(String(requests[0].timestamp));
  });

  it("OAID 未就绪时省略请求头并继续发送", async () => {
    const settings = { ...config(), getOaid: () => undefined };
    const tracker = createAndroidTracker(settings);
    tracker.init();
    tracker.visitPage("/");
    await flush();
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][1].headers).not.toHaveProperty("oaid");
    expect(request.mock.calls[0][1].headers.deviceId).toBe("android-id");
  });

  it("设备信息异步返回前切号、改属性，不改变既有事件快照", async () => {
    let userId = "";
    let resolveDevice!: (id: string) => void;
    const settings = config();
    settings.getUserId = () => userId;
    settings.getDeviceId.mockReturnValue(new Promise<string>((resolve) => { resolveDevice = resolve; }));
    const tracker = createAndroidTracker(settings);
    tracker.init();
    tracker.visitPage("/login");
    userId = "user-a";
    const properties = { registerWay: "SMS_CODE", pageUrl: "/login", eventName: "wrong", extra: { value: 1 } };
    expect(tracker.track("custom", "login_success", properties)).toBeUndefined();
    userId = "user-b";
    properties.extra.value = 2;
    tracker.visitPage("/mine");
    tracker.track("custom", "login_success", { registerWay: "PASSWORD" });
    userId = "";
    tracker.track("custom", "login_success");
    await Promise.resolve();
    resolveDevice("android-id");
    await flush();
    expect(request.mock.calls.map(([, options]) => options.headers.DJId)).toEqual(["", "user-a", "user-b", "user-b", ""]);
    const payload = JSON.parse(request.mock.calls[1][1].body);
    expect(payload).toMatchObject({ pageUrl: "/login", eventType: "custom", trackParams: {
      eventName: "login_success", registerWay: "SMS_CODE", extra: { value: 1 },
    } });
    expect(payload.trackParams).not.toHaveProperty("pageUrl");
  });

  it.each(["", "   ", new Error("unavailable")])("AndroidId 不可用时发送空设备标识：%s", async (id) => {
    const settings = config();
    if (id instanceof Error) {
      settings.getDeviceId.mockRejectedValue(id);
    } else {
      settings.getDeviceId.mockResolvedValue(id);
    }
    const tracker = createAndroidTracker(settings);
    tracker.init();
    tracker.visitPage("/");
    await flush();
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][1].headers.deviceId).toBe("");
  });

  it.each([{ debug: true }, { baseUrl: "" }])("debug 或缺失域名只打印，不读取设备信息", async (override) => {
    const settings = { ...config(), ...override };
    const tracker = createAndroidTracker(settings);
    tracker.init();
    tracker.visitPage("/");
    expect(settings.logEvent).toHaveBeenCalledOnce();
    expect(settings.logRequest).toHaveBeenCalledWith("skipped", { eventName: "page_view", reason: override.debug ? "debug_only" : "missing_base_url" });
    expect(settings.getDeviceId).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it("开发模式通过 logger 记录事件，同时正常上报", async () => {
    const settings = { ...config(), logInDevelopment: true };
    const tracker = createAndroidTracker(settings);
    tracker.init();
    tracker.visitPage("/mine");
    await flush();
    expect(settings.logEvent).toHaveBeenCalledWith(expect.objectContaining({
      pageUrl: "/mine", eventType: "pageView", trackParams: { eventName: "page_view", fromPath: "" },
    }));
    expect(request).toHaveBeenCalledOnce();
    expect(settings.logRequest).toHaveBeenCalledWith("start", { eventName: "page_view" });
    expect(settings.logRequest).toHaveBeenCalledWith("response", { eventName: "page_view", status: 200 });
  });

  it("网络和序列化失败不会抛出或重试", async () => {
    request.mockRejectedValue(new Error("offline"));
    const tracker = createAndroidTracker(config());
    tracker.init();
    tracker.visitPage("/");
    await flush();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => tracker.track("custom", "login_success", circular)).not.toThrow();
    expect(request).toHaveBeenCalledOnce();
  });

  it("销毁后不补发旧事件，重新初始化可报告首屏", async () => {
    let resolveDevice!: (id: string) => void;
    const settings = config();
    settings.getDeviceId.mockReturnValue(new Promise<string>((resolve) => { resolveDevice = resolve; }));
    const tracker = createAndroidTracker(settings);
    tracker.init();
    tracker.visitPage("/");
    await Promise.resolve();
    tracker.destroy();
    tracker.init();
    tracker.visitPage("/");
    await Promise.resolve();
    resolveDevice("android-id");
    await flush();
    expect(request).toHaveBeenCalledOnce();
  });

  it("网络超时取消请求，设备读取超时仍发送一次", async () => {
    request.mockReturnValue(new Promise(() => {}));
    const settings = config();
    const tracker = createAndroidTracker(settings);
    tracker.init();
    tracker.visitPage("/");
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledOnce();
    const signal = request.mock.calls[0][1].signal;
    await vi.advanceTimersByTimeAsync(14_999);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    let resolveDevice!: (id: string) => void;
    settings.getDeviceId.mockReturnValue(new Promise<string>((resolve) => { resolveDevice = resolve; }));
    tracker.visitPage("/mine");
    request.mockResolvedValue({ status: 200 });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1].headers.deviceId).toBe("");
    resolveDevice("android-id");
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("iOS 入口始终为空实现", () => {
    iosTracker.init();
    iosTracker.visitPage("/");
    iosTracker.track("custom", "login_success");
    iosTracker.destroy();
    expect(request).not.toHaveBeenCalled();
  });
});
