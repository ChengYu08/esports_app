import type { Tracker, TrackPayload } from "./types";

type Config = {
  baseUrl: string;
  debug: boolean;
  logInDevelopment: boolean;
  logEvent: (payload: TrackPayload) => void;
  logRequest: (stage: string, details: { eventName: string; status?: number; reason?: string }) => void;
  getDeviceId: () => Promise<string>;
  getUserId: () => string;
  getVersion: () => string;
  getBrand: () => string;
  getModel: () => string;
  getReferer: () => string;
  getOaid: () => string | undefined;
};

const REQUEST_TIMEOUT_MS = 15_000;

/** 只在 Android 入口引用；身份与页面在调用时固定，异步读取设备信息不会串号。 */
export function createAndroidTracker(config: Config): Tracker {
  let enabled = false;
  let generation = 0;
  let currentPath = "";

  const tracker: Tracker = {
    init() {
      enabled = true;
    },
    destroy() {
      enabled = false;
      generation += 1;
      currentPath = "";
    },
    visitPage(pathname) {
      if (!enabled || !pathname || pathname === currentPath) {
        return;
      }
      const fromPath = currentPath;
      currentPath = pathname;
      tracker.track("pageView", "page_view", { pageUrl: pathname, fromPath });
    },
    track(eventType, eventName, properties) {
      if (!enabled) {
        return;
      }
      try {
        const { pageUrl, ...businessProperties } = properties ?? {};
        const timestamp = Date.now();
        const payload: TrackPayload = {
          pageUrl: typeof pageUrl === "string" ? pageUrl : currentPath,
          timestamp,
          eventType,
          trackParams: { ...businessProperties, eventName },
        };
        // 立即序列化，避免调用后属性对象被修改，或异步期间切换页面。
        const body = JSON.stringify(payload);
        const baseUrl = config.baseUrl.trim().replace(/\/+$/, "");
        if (config.logInDevelopment || config.debug || !baseUrl) {
          config.logEvent(payload);
        }
        if (config.debug || !baseUrl) {
          config.logRequest("skipped", { eventName, reason: config.debug ? "debug_only" : "missing_base_url" });
          return;
        }
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          DJPlatform: "dianjing-android",
          DJOs: "Android",
          DJVersion: config.getVersion(),
          DJTimestamp: String(timestamp),
          DJId: config.getUserId(),
          Referer: config.getReferer(),
        };
        const eventGeneration = generation;
        const send = async () => {
          let readTimer: ReturnType<typeof setTimeout>;
          const readTimeout = new Promise<string>((resolve) => { readTimer = setTimeout(() => resolve(""), 1000); });
          const deviceId = await Promise.race([
            Promise.resolve().then(() => config.getDeviceId()).then((id) => id.trim()).catch(() => ""),
            readTimeout,
          ]).finally(() => clearTimeout(readTimer));
          if (!enabled || eventGeneration !== generation) {
            config.logRequest("skipped", { eventName, reason: "tracker_stopped" });
            return;
          }
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
          try {
            config.logRequest("start", { eventName });
            const oaid = config.getOaid();
            const response = await fetch(`${baseUrl}/api/monitor/hit`, {
              method: "POST",
              headers: { ...headers, deviceId, brand: config.getBrand(), model: config.getModel(), ...(oaid ? { oaid } : {}) },
              body,
              credentials: "omit",
              signal: controller.signal,
            });
            config.logRequest("response", { eventName, status: response.status });
          } catch (error) {
            config.logRequest("failed", { eventName, reason: controller.signal.aborted ? "timeout" : error instanceof Error ? error.message : "network_error" });
          } finally {
            clearTimeout(timer);
          }
          // 网关成功返回空响应，不解析 JSON，也不触发业务错误拦截。
        };
        send().catch(() => undefined);
      } catch {
        // 埋点失败不能中断业务，包括配置读取和序列化异常。
      }
    },
  };
  return tracker;
}
