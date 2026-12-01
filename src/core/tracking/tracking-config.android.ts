/** 地址仅由 Android 环境文件注入，缺失时不发送请求。 */
export const trackingConfig = {
  baseUrl: process.env.EXPO_PUBLIC_TRACK_BASE_URL_ANDROID ?? "",
  debug: process.env.EXPO_PUBLIC_TRACK_DEBUG_ANDROID === "true",
};
