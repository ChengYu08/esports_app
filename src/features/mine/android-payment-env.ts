import Constants from "expo-constants";

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;
const configuredAlipayAppId =
  extra.alipayAppId ?? process.env.EXPO_PUBLIC_ALIPAY_APP_ID;

export const androidPaymentEnv = {
  alipayAppId:
    typeof configuredAlipayAppId === "string" ? configuredAlipayAppId : "",
};
