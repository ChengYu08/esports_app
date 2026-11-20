import axios, { isAxiosError } from "axios";
import CryptoJS from "crypto-js";

import { env } from "@/core/config/env";
import { storage } from "@/core/storage/storage";
import { logger } from "@/core/logging/logger";
import { getDeviceHeaders } from "@/core/network/device-headers";
import ExpoAppToolkit from "../../../modules/expo-app-toolkit";

const BASE_URL = env.environment === "production" ? "https://api.pzds.com" : "http://api.yingbowl.com";
const PATH = "/api/app-client/v2/user/public/attributionReportV2";
const REPORT_DATE_KEY = "attribution.activation.reportDate.v1";
let activeReport: Promise<void> | null = null;
let reportStage = "idle";

function localDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** 与旧 Android 请求签名的 URL 编码保持一致。 */
function encodeBody(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*~]/g, (char) => char === "~" ? "%29" : `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

async function withDeadline<T>(task: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("device info timeout")), 15_000); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function report(): Promise<void> {
  reportStage = "prepare";
  const eventTime = Date.now();
  const date = localDateTime(new Date(eventTime)).slice(0, 10);
  if (await storage.get(REPORT_DATE_KEY) === date) {
    logger.debug("attribution.activation_skipped", { reason: "already_reported_today", date });
    return;
  }
  const toolkit = ExpoAppToolkit;
  if (!toolkit?.getAttributionAppInfo) {
    logger.warn("attribution.activation_skipped", { reason: "native_app_info_unavailable" });
    return;
  }

  reportStage = "device_info";
  const settled = await Promise.allSettled([
    withDeadline(toolkit.getAttributionAppInfo()),
    withDeadline(toolkit.getOAID?.() ?? Promise.resolve("")),
    withDeadline(toolkit.getAndroidId?.() ?? Promise.resolve("")),
    withDeadline(toolkit.getWebViewUserAgent?.() ?? Promise.resolve("")),
    withDeadline(toolkit.getPzChannel?.() ?? Promise.resolve("")),
  ] as const);
  const [infoResult, oaidResult, androidIdResult, uaResult, channelResult] = settled;
  if (infoResult.status !== "fulfilled" || !infoResult.value.packageName) {
    logger.warn("attribution.activation_skipped", { reason: "app_info_unavailable" });
    return;
  }
  const info = infoResult.value;
  const oaid = oaidResult.status === "fulfilled" ? oaidResult.value : "";
  const androidId = androidIdResult.status === "fulfilled" ? androidIdResult.value : "";
  const ua = uaResult.status === "fulfilled" ? uaResult.value : "";
  const channelSource = channelResult.status === "fulfilled" ? channelResult.value : "";
  const body = JSON.stringify({
    appCode: "PZDJ", callbackType: 0, eventTime, apkType: 0,
    ...(channelSource ? { channelSource } : {}),
    ...(oaid ? { oaid } : {}), ...(androidId ? { androidId } : {}), ...(ua ? { ua } : {}),
    ...(info.firstInstallTime > 0 ? { firstInstallTime: info.firstInstallTime } : {}),
    packageName: info.packageName, versionCode: info.versionCode,
  });
  reportStage = "sign";
  const timestamp = Date.now();
  const random = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  const sign = CryptoJS.MD5(`PZTimestamp=${timestamp}&Random=${random}&2147483647=${encodeBody(body)}&accessKey=3qXyB7uf`).toString();
  reportStage = "request";
  const response = await axios.post<{ success?: boolean }>(`${BASE_URL}${PATH}`, body, {
    timeout: 15_000,
    headers: { ...getDeviceHeaders(), ...(oaid ? { oaid } : {}), ...(androidId ? { androidId } : {}), ...(ua && /^[\x20-\x7e]+$/.test(ua) ? { ua } : {}), "Content-Type": "application/json", platform: "ANDROID", PZPlatform: "android", PZOs: "android", PZVersion: info.versionName, PZVersionCode: String(info.versionCode), PZTimestamp: String(timestamp), Random: random, Sign: sign },
  });
  if (response.data?.success === true) {
    reportStage = "save_date";
    await storage.set(REPORT_DATE_KEY, date);
    logger.debug("attribution.activation_reported");
  } else {
    logger.warn("attribution.activation_rejected");
  }
}

/** 隐私授权后调用，同一进程内合并并发请求。 */
export function reportActivation(): void {
  if (activeReport) return;
  activeReport = report().catch((error: unknown) => {
    logger.warn("attribution.activation_failed", {
      stage: reportStage,
      errorType: error instanceof Error ? error.name : "unknown",
      errorCode: isAxiosError(error) ? error.code : undefined,
      status: isAxiosError(error) ? error.response?.status : undefined,
    });
  }).finally(() => { activeReport = null; });
}
