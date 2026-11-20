import { Platform } from "react-native";

import { env } from "@/core/config/env";

/**
 * App-level links that may change independently from the app code.
 * Protocol pages are hosted on PC; content is managed server-side by code.
 */

// iOS 端协议编码统一追加 `_ios` 后缀（后台按平台区分协议内容）
const protocolCode = (code: string) =>
  Platform.OS === "ios" ? `${code}_ios` : code;

// 协议页基础域名按平台取自环境配置（生产/测试域名区分在 env 内完成）
const protocolBaseUrl = Platform.select({
  ios: env.protocolBaseUrlIos,
  android: env.protocolBaseUrlAndroid,
  default: env.protocolBaseUrlAndroid,
});

export const APP_LINKS = {
  userAgreement: `${protocolBaseUrl}/public/protocols?code=${protocolCode("user_server")}`,
  privacyPolicy: `${protocolBaseUrl}/public/protocols?code=${protocolCode("user_privacy")}`,
  // 盼之电竞购买须知（钻石充值页，安卓充值页 rechargeAgreement 同 code）
  purchaseNotice: `${protocolBaseUrl}/public/protocols?code=${protocolCode("user_recharge")}`,
  rechargeAgreement: `${protocolBaseUrl}/public/protocols?code=${protocolCode("user_recharge")}`,
  // 提现协议 / 陪玩提现规则（代客下单等下单流程页勾选区，code 与 PC 端 protocol-codes.ts 对齐）
  withdrawAgreement: `${protocolBaseUrl}/public/protocols?code=${protocolCode("user_withdraw")}`,
  companionWithdrawRule: `${protocolBaseUrl}/public/protocols?code=${protocolCode("companion_withdraw_rule")}`,
  // 注销协议（注销流程页《注销协议》入口）
  accountCancellation: `${protocolBaseUrl}/public/protocols?code=${protocolCode("user_cancellation")}`,
  // 盼之电竞社区公约（发视频页协议勾选链接）
  communityAgreement: `${protocolBaseUrl}/public/protocols?code=${protocolCode("community_agreement")}`,
} as const;
