import { apiClient } from "@/core/network/api-client";

type ApiEnvelope<T> = {
  code?: string;
  info?: string;
  data?: T;
};

export type IapProductVO = {
  productId: string;
  /** 数字字符串（服务端 Long 序列化为 string） */
  starAmount: string;
  productType: "CONSUMABLE" | "NON_CONSUMABLE" | "AUTO_RENEWABLE" | "NON_RENEWING";
};

export type AppleIapEnvironment = "PRODUCTION" | "SANDBOX";

export type AppleIapScope = {
  appCode: string;
  environment: AppleIapEnvironment;
};

export type PurchaseIntentVO = {
  intentNo: string;
  environment: AppleIapEnvironment;
  appAccountToken: string;
  productId: string;
  productType: IapProductVO["productType"];
  starAmount: string;
  expiresAt?: string;
};

export type IapTransactionResultStatus = "DELIVERED" | "PENDING" | "REJECTED";

export type IapTransactionResultVO = {
  paymentId?: string;
  appleTransactionId?: string;
  status: IapTransactionResultStatus;
  message?: string;
};

export type IapLedgerContextVO = {
  businessEnvironment: AppleIapEnvironment;
  sandboxAdmissionEnabled: boolean;
  starBalance: number | string;
  pendingPan: number | string;
  panBalance: number | string;
  notice?: string;
};

function scopedPath(scope: AppleIapScope, resource: string): string {
  const appCode = scope.appCode.trim();
  if (!appCode) {
    throw new Error("苹果充值暂不可用，请稍后重试");
  }
  return `/client/v1/iap/apps/${encodeURIComponent(appCode)}/${resource}?environment=${scope.environment}`;
}

function requireSuccess<T>(response: ApiEnvelope<T>, fallback: string): T {
  if (response.code !== "SUCCESS" || response.data == null) {
    throw new Error(response.info || fallback);
  }
  return response.data;
}

export async function fetchIapProducts(
  token: string,
  scope: AppleIapScope,
): Promise<IapProductVO[]> {
  const response = await apiClient<ApiEnvelope<IapProductVO[]>>(
    scopedPath(scope, "products"),
    { method: "GET", token },
  );
  return requireSuccess(response, "充值档位查询失败");
}

export async function createPurchaseIntent(
  payload: { productId: string; clientRequestId: string },
  token: string,
  scope: AppleIapScope,
): Promise<PurchaseIntentVO> {
  const response = await apiClient<ApiEnvelope<PurchaseIntentVO>>(
    scopedPath(scope, "purchase-intents"),
    { method: "POST", token, body: payload },
  );
  return requireSuccess(response, "创建购买意图失败");
}

export async function submitIapTransactions(
  jwsList: string[],
  token: string,
  scope: AppleIapScope,
): Promise<IapTransactionResultVO[]> {
  const response = await apiClient<ApiEnvelope<IapTransactionResultVO[]>>(
    scopedPath(scope, "transactions"),
    {
      method: "POST",
      token,
      body: { transactions: jwsList.map((jws) => ({ jws })) },
    },
  );
  return requireSuccess(response, "苹果交易上报失败");
}

export async function fetchIapTransactionStatus(
  paymentId: string,
  token: string,
  scope: AppleIapScope,
): Promise<IapTransactionResultVO> {
  const response = await apiClient<ApiEnvelope<IapTransactionResultVO>>(
    scopedPath(scope, `transactions/${encodeURIComponent(paymentId)}`),
    { method: "GET", token },
  );
  return requireSuccess(response, "苹果交易状态查询失败");
}

export async function fetchIapLedgerContext(
  token: string,
  orderId?: number | string,
): Promise<IapLedgerContextVO> {
  const query = orderId == null ? "" : `?orderId=${encodeURIComponent(orderId)}`;
  const response = await apiClient<ApiEnvelope<IapLedgerContextVO>>(
    `/client/v1/iap/context${query}`,
    { method: "GET", token },
  );
  return requireSuccess(response, "账本信息查询失败");
}
