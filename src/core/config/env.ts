import { Platform } from "react-native";
import { z } from "zod";
import { platformValues } from "./platform-values";

const envSchema = z.object({
  apiBaseUrl: z.string().url().default("https://djapi.jiaolongge.cn"),
  ssoBaseUrl: z.string().url().default("https://auth.jiaolongge.cn"),
  protocolBaseUrlIos: z.string().url(),
  protocolBaseUrlAndroid: z.string().url(),
  referer: z.string().url(),
  environment: z
    .enum(["development", "preview", "production"])
    .default("development"),
  ssoClientAppId: z.string().min(1),
  iapAppCode: z.string().trim().max(64).default(""),
  ssoClientSecret: z.string().default(""),
  aliyunIosAuthKey: z.string().default(""),
  aliyunAndroidAuthKey: z.string().default(""),
  rongCloudAppKey: z.string().default(""),
  miPushAppId: z.string().default(""),
  miPushAppKey: z.string().default(""),
  oppoPushAppKey: z.string().default(""),
  oppoPushAppSecret: z.string().default(""),
  agoraAppId: z.string().default(""),
});

const isIos = Platform.OS === "ios";
const environment = platformValues.EXPO_PUBLIC_ENVIRONMENT;
const protocolBaseUrl =
  (isIos
    ? platformValues.EXPO_PUBLIC_PROTOCOL_BASE_URL_IOS
    : platformValues.EXPO_PUBLIC_PROTOCOL_BASE_URL_ANDROID) ??
  "https://djoss.jiaolongge.cn/dj-oss-upload";
const refererBase = protocolBaseUrl;
const referer = isIos ? refererBase : `${refererBase}/`;

export const env = envSchema.parse({
  apiBaseUrl: isIos
    ? platformValues.EXPO_PUBLIC_API_BASE_URL_IOS
    : platformValues.EXPO_PUBLIC_API_BASE_URL_ANDROID,
  ssoBaseUrl: isIos
    ? platformValues.EXPO_PUBLIC_SSO_BASE_URL_IOS
    : platformValues.EXPO_PUBLIC_SSO_BASE_URL_ANDROID,
  protocolBaseUrlIos: protocolBaseUrl,
  protocolBaseUrlAndroid: protocolBaseUrl,
  referer,
  environment,
  ssoClientAppId: isIos
    ? platformValues.EXPO_PUBLIC_SSO_IOS_CLIENT_APP_ID || "dianjing-ios"
    : "dianjing-android",
  iapAppCode: platformValues.EXPO_PUBLIC_IAP_APP_CODE_IOS,
  ssoClientSecret: isIos
    ? platformValues.EXPO_PUBLIC_SSO_IOS_CLIENT_SECRET
    : platformValues.EXPO_PUBLIC_SSO_ANDROID_CLIENT_SECRET,
  aliyunIosAuthKey: platformValues.EXPO_PUBLIC_ALIYUN_IOS_AUTH_KEY,
  aliyunAndroidAuthKey: platformValues.EXPO_PUBLIC_ALIYUN_ANDROID_AUTH_KEY,
  rongCloudAppKey: platformValues.EXPO_PUBLIC_RONGCLOUD_APP_KEY,
  miPushAppId: platformValues.EXPO_PUBLIC_MI_PUSH_APP_ID,
  miPushAppKey: platformValues.EXPO_PUBLIC_MI_PUSH_APP_KEY,
  oppoPushAppKey: platformValues.EXPO_PUBLIC_OPPO_PUSH_APP_KEY,
  oppoPushAppSecret: platformValues.EXPO_PUBLIC_OPPO_PUSH_APP_SECRET,
  agoraAppId: platformValues.EXPO_PUBLIC_AGORA_APP_ID,
});

console.log(
  "[ENV-CHECK]",
  JSON.stringify({
    environment: env.environment,
    apiBaseUrl: env.apiBaseUrl,
    ssoBaseUrl: env.ssoBaseUrl,
    protocolBaseUrl: isIos
      ? env.protocolBaseUrlIos
      : env.protocolBaseUrlAndroid,
  }),
);
