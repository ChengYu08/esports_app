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

/** 环境提示仅用于路由，交易真实性和账本归属始终由服务端验签确定。 */
export function getPurchaseEnvironment(purchase: Purchase): AppleIapEnvironment {
  if ("environmentIOS" in purchase && purchase.environmentIOS) {
    return parseAppleIapEnvironment(purchase.environmentIOS);
  }
  try {
    const payload = getTransactionJws(purchase).split(".")[1];
    if (payload) {
      const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
      const data: unknown = JSON.parse(Utf8.stringify(Base64.parse(base64)));
      if (data && typeof data === "object" && "environment" in data) {
        return parseAppleIapEnvironment(data.environment);
      }
    }
  } catch {
    // 缺少可靠环境提示时保留交易，不能套用当前购买环境上报历史交易。
  }
  throw new Error("暂时无法确认这笔苹果交易的环境，请稍后重试");
}
