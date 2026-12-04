import Base64 from "crypto-js/enc-base64";
import Utf8 from "crypto-js/enc-utf8";
import type { Purchase } from "expo-iap";

import type { AppleIapEnvironment } from "./apple-star.api";

export function parseAppleIapEnvironment(value: unknown): AppleIapEnvironment {
  const environment = typeof value === "string" ? value.toUpperCase() : "";
  if (environment === "PRODUCTION" || environment === "SANDBOX") {
    return environment;
  }
  throw new Error("暂时无法确认苹果购买环境，请稍后重试");
}

export function getTransactionJws(purchase: Purchase): string {
  if (typeof purchase.purchaseToken !== "string" || !purchase.purchaseToken) {
    throw new Error("未获取到苹果交易凭证，请稍后重试");
  }
  return purchase.purchaseToken;
}

function getTransactionPayload(purchase: Purchase): Record<string, unknown> | null {
  try {
    const payload = getTransactionJws(purchase).split(".")[1];
    if (payload) {
      const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
      const data: unknown = JSON.parse(Utf8.stringify(Base64.parse(base64)));
      if (data && typeof data === "object" && !Array.isArray(data)) {
        return data as Record<string, unknown>;
      }
    }
  } catch {
    // 本地解析只辅助匹配和去重，交易真实性仍由服务端验证。
  }
  return null;
}

/** 环境提示仅辅助本地去重，不参与接口路由或账本选择。 */
export function getPurchaseEnvironment(purchase: Purchase): AppleIapEnvironment {
  if ("environmentIOS" in purchase && purchase.environmentIOS) {
    return parseAppleIapEnvironment(purchase.environmentIOS);
  }
  const payload = getTransactionPayload(purchase);
  if (payload?.environment) {
    return parseAppleIapEnvironment(payload.environment);
  }
  throw new Error("暂时无法确认这笔苹果交易的环境，请稍后重试");
}

/** 只用于区分本次购买与历史补单，不能据此向用户发放权益。 */
export function getPurchaseAppAccountToken(purchase: Purchase): string | null {
  const nativeToken = "appAccountToken" in purchase ? purchase.appAccountToken : null;
  const token = nativeToken || getTransactionPayload(purchase)?.appAccountToken;
  return typeof token === "string" && token ? token.toLowerCase() : null;
}

export function getPurchaseKey(purchase: Purchase): string {
  const transactionId = purchase.transactionId || purchase.id;
  if (!transactionId) {
    throw new Error("未获取到苹果交易号");
  }
  let environment = "UNKNOWN";
  try {
    environment = getPurchaseEnvironment(purchase);
  } catch {
    // 缺少环境提示不能阻断上报；意图 Token 仍可区分不同购买。
  }
  return `${environment}:${transactionId}:${getPurchaseAppAccountToken(purchase) ?? ""}`;
}
