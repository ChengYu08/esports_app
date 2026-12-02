import { useAuthStore } from "@esports/auth";
import Constants from "expo-constants";

import ExpoAppToolkit from "../../../modules/expo-app-toolkit";
import { getDeviceHeaders } from "@/core/network/device-headers";
import { logger } from "@/core/logging/logger";
import { env } from "@/core/config/env";
import { createAndroidTracker } from "./tracker-core.android";
import { trackingConfig } from "./tracking-config.android";

let deviceInfo: typeof import("expo-device") | undefined;
let androidId = "";
let pendingDeviceId: Promise<string> | undefined;

export const tracker = createAndroidTracker({
  ...trackingConfig,
  logInDevelopment: typeof __DEV__ !== "undefined" && __DEV__,
  logRequest: (stage, details) => {
    if (typeof __DEV__ !== "undefined" && __DEV__) {
      logger.debug(`tracking.request.${stage}`, details);
    }
  },
  logEvent: (payload) => {
    const properties = Object.fromEntries(
      Object.entries(payload.trackParams).filter(([, value]) =>
        value == null || ["string", "number", "boolean"].includes(typeof value)),
    );
    logger.debug("tracking.event", {
      ...properties,
      pageUrl: payload.pageUrl,
      timestamp: payload.timestamp,
      eventType: payload.eventType,
      eventName: payload.trackParams.eventName,
    });
  },
  getDeviceId: async () => {
    // 延迟加载设备信息，避免模块导入阶段在隐私同意前读取品牌和型号。
    import("expo-device").then((info) => { deviceInfo = info; }).catch(() => undefined);
    if (androidId) {
      return androidId;
    }
    const cached = getDeviceHeaders().androidId?.trim();
    if (cached) {
      androidId = cached;
      return androidId;
    }
    if (!pendingDeviceId) {
      const read = Promise.resolve().then(() => ExpoAppToolkit?.getAndroidId?.() ?? "")
        .then((value) => {
          const id = value.trim();
          if (id) {
            androidId = id;
          }
          return id;
        }).catch(() => "");
      let timer: ReturnType<typeof setTimeout>;
      const timeout = new Promise<string>((resolve) => { timer = setTimeout(() => resolve(""), 1000); });
      const task = Promise.race([read, timeout]).finally(() => {
        clearTimeout(timer);
        if (pendingDeviceId === task) {
          pendingDeviceId = undefined;
        }
      });
      pendingDeviceId = task;
    }
    return pendingDeviceId;
  },
  getUserId: () => String(useAuthStore.getState().user?.id ?? ""),
  getVersion: () => Constants.expoConfig?.version ?? "",
  getBrand: () => deviceInfo?.brand ?? "",
  getModel: () => deviceInfo?.modelName ?? "",
  getReferer: () => env.referer,
  getOaid: () => getDeviceHeaders().oaid,
});
