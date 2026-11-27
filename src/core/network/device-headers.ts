import { Platform } from "react-native";

import ExpoAppToolkit from "../../../modules/expo-app-toolkit";

type DeviceHeaders = { oaid?: string; androidId?: string; ua?: string };

let headers: DeviceHeaders = {};
let initialized = false;

/** 仅在隐私政策同意后调用，不阻塞业务请求。 */
export function initializeDeviceHeaders(): void {
  if (Platform.OS !== "android" || !ExpoAppToolkit || initialized) {
    return;
  }
  initialized = true;

  ExpoAppToolkit.getAndroidId?.().then((androidId) => {
    if (androidId?.trim()) headers.androidId = androidId;
  }).catch(() => undefined);

  ExpoAppToolkit.getWebViewUserAgent?.().then((ua) => {
    // HTTP 请求头只能使用可传输的字符，避免设备 UA 导致请求失败。
    if (ua?.trim() && /^[\x20-\x7e]+$/.test(ua)) headers.ua = ua;
  }).catch(() => undefined);

  ExpoAppToolkit.getOAID?.().then((oaid) => {
    if (oaid?.trim()) headers.oaid = oaid;
  }).catch(() => undefined);
}

export function getDeviceHeaders(): DeviceHeaders {
  return { ...headers };
}
