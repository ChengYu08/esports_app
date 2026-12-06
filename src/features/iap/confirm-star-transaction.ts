import type { Purchase } from "expo-iap";

import {
  fetchIapTransactionStatus,
  submitIapTransactions,
  type IapTransactionResultVO,
} from "./apple-star.api";
import { getPurchaseEnvironment, getTransactionJws } from "./apple-star-environment";

function checkTransactionResult(
  result: IapTransactionResultVO | undefined,
  transactionId: string,
  paymentId?: string,
): IapTransactionResultVO {
  if (!result) {
    throw new Error("未获取到苹果交易处理结果，请稍后重试");
  }
  if (
    (result.paymentId != null && (typeof result.paymentId !== "string" || !/^[1-9]\d*$/.test(result.paymentId))) ||
    (result.appleTransactionId && result.appleTransactionId !== transactionId) ||
    (paymentId && result.paymentId !== paymentId) ||
    (result.status === "DELIVERED" && (!result.paymentId || result.appleTransactionId !== transactionId))
  ) {
    throw new Error("苹果交易处理结果不一致，请联系客服核实");
  }
  if (result.status !== "DELIVERED" && result.status !== "PENDING") {
    throw new Error(result.message || "交易凭证校验失败，请联系客服");
  }
  return result;
}

/** 有限查询到账状态；超过等待时间或查询失败后保留交易，交给下次重放。 */
export async function confirmStarTransaction({
  purchase,
  token,
  appCode,
  isActive,
}: {
  purchase: Purchase;
  token: string;
  appCode: string;
  isActive: () => boolean;
}): Promise<IapTransactionResultVO | null> {
  if (!isActive()) {
    return null;
  }
  const transactionId = purchase.transactionId || purchase.id;
  if (!transactionId) {
    throw new Error("未获取到苹果交易号");
  }
  const scope = { appCode, environment: getPurchaseEnvironment(purchase) };
  const [submitted] = await submitIapTransactions([getTransactionJws(purchase)], token, scope);
  if (!isActive()) {
    return null;
  }
  let result = checkTransactionResult(submitted, transactionId);
  for (let attempt = 0; attempt < 4 && result.status === "PENDING" && result.paymentId; attempt++) {
    if (!isActive()) {
      return null;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    if (!isActive()) {
      return null;
    }
    let queried: IapTransactionResultVO;
    try {
      queried = await fetchIapTransactionStatus(result.paymentId, token, scope);
    } catch {
      // 查询失败不能被当作已到账，也不能提前结束 StoreKit 交易。
      return isActive() ? result : null;
    }
    result = checkTransactionResult(queried, transactionId, result.paymentId);
  }
  return isActive() ? result : null;
}
