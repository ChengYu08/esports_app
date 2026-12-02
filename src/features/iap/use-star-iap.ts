import * as Crypto from "expo-crypto";
import {
  ErrorCode,
  finishTransaction as finishStoreTransaction,
  getAppTransactionIOS,
  getPendingTransactionsIOS,
  type Product,
  type Purchase,
  useIAP,
} from "expo-iap";
import { requireOptionalNativeModule } from "expo";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import { env } from "@/core/config/env";

import {
  createPurchaseIntent,
  fetchIapLedgerContext,
  fetchIapProducts,
  type AppleIapEnvironment,
  type IapLedgerContextVO,
} from "./apple-star.api";
import { getPurchaseEnvironment, parseAppleIapEnvironment } from "./apple-star-environment";
import { confirmStarTransaction } from "./confirm-star-transaction";

export type StarPackage = {
  productId: string;
  stars: string;
};

export type StarIapStatus =
  | "idle"
  | "loading"
  | "ready"
  | "purchasing"
  | "pending"
  | "verifying"
  | "success"
  | "error";

type UseStarIapOptions = {
  token: string | null;
  onDelivered?: () => void;
  onPending?: (result: { message?: string }) => void;
};

type UseStarIapResult = {
  connected: boolean;
  /** 服务端下发的可售档位（为空表示尚未加载或无可用档位） */
  packages: StarPackage[];
  /** StoreKit 商品详情，按 productId 与 packages 对齐取价格 */
  products: Product[];
  status: StarIapStatus;
  errorMessage: string | null;
  ledgerContext: IapLedgerContextVO | null;
  purchase: (productId: string) => Promise<void>;
  reload: () => void;
  clearError: () => void;
};

const FREQUENCY_LIMIT_MESSAGE = "操作过于频繁";

function getPurchaseErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: ErrorCode }).code;
    if (code === ErrorCode.UserCancelled) {
      return "已取消购买";
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "购买失败，请稍后重试";
}

function useNativeStarIap({
  token,
  onDelivered,
  onPending,
}: UseStarIapOptions): UseStarIapResult {
  const [status, setStatus] = useState<StarIapStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [packages, setPackages] = useState<StarPackage[]>([]);
  const [environment, setEnvironment] = useState<AppleIapEnvironment | null>(null);
  const [ledgerContext, setLedgerContext] = useState<IapLedgerContextVO | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const processingTransactionsRef = useRef(new Set<string>());
  const finishedTransactionsRef = useRef(new Set<string>());
  const purchasingRef = useRef(false);
  const sessionRef = useRef({ token, active: true });
  const catalogSessionRef = useRef<object | null>(null);
  const onDeliveredRef = useRef(onDelivered);
  const onPendingRef = useRef(onPending);

  useEffect(() => {
    const session = { token, active: true };
    sessionRef.current = session;
    purchasingRef.current = false;
    return () => {
      session.active = false;
    };
  }, [token]);

  useEffect(() => {
    onDeliveredRef.current = onDelivered;
    onPendingRef.current = onPending;
  }, [onDelivered, onPending]);

  const handlePurchaseSuccess = useCallback(
    (purchase: Purchase) => {
      const session = sessionRef.current;
      if (!token || !session.active || session.token !== token) {
        return;
      }
      if (purchase.purchaseState === "pending") {
        setStatus("pending");
        return;
      }

      if (purchase.purchaseState !== "purchased") {
        setStatus("error");
        setErrorMessage("苹果交易状态异常");
        return;
      }

      let transactionKey: string;
      try {
        transactionKey = `${getPurchaseEnvironment(purchase)}:${purchase.transactionId || purchase.id}`;
      } catch (error) {
        setStatus("error");
        setErrorMessage(getPurchaseErrorMessage(error));
        return;
      }
      if (
        processingTransactionsRef.current.has(transactionKey) ||
        finishedTransactionsRef.current.has(transactionKey)
      ) {
        return;
      }
      processingTransactionsRef.current.add(transactionKey);
      setStatus("verifying");
      setErrorMessage(null);
      const isActive = () => session.active && sessionRef.current === session;
      confirmStarTransaction({ purchase, token, appCode: env.iapAppCode, isActive })
        .then(async (result) => {
          if (!result || !isActive()) {
            return;
          }
          if (result.status === "PENDING") {
            setStatus("pending");
            onPendingRef.current?.({ message: result.message });
            return;
          }
          await finishStoreTransaction({ purchase, isConsumable: true });
          finishedTransactionsRef.current.add(transactionKey);
          if (!isActive()) {
            return;
          }
          setStatus("success");
          onDeliveredRef.current?.();
          fetchIapLedgerContext(token).then((context) => {
            if (isActive()) {
              setLedgerContext(context);
            }
          }).catch(() => {
            // 到账结果已确认，账本展示刷新失败时保留上次值。
          });
        })
        .catch((error: unknown) => {
          if (isActive()) {
            setStatus("error");
            setErrorMessage(getPurchaseErrorMessage(error));
          }
        })
        .finally(() => {
          processingTransactionsRef.current.delete(transactionKey);
        });
    },
    [token],
  );

  const {
    connected,
    products,
    fetchProducts,
    requestPurchase,
  } = useIAP({
    onPurchaseSuccess: handlePurchaseSuccess,
    onPurchaseError: (error) => {
      setStatus("error");
      setErrorMessage(getPurchaseErrorMessage(error));
    },
    onError: (error) => {
      setStatus("error");
      setErrorMessage(error.message);
    },
  });

  // Apple 环境来自 StoreKit，不使用业务 API 的测试/生产配置代替。
  useEffect(() => {
    let active = true;
    const sessionChanged = catalogSessionRef.current !== sessionRef.current;
    catalogSessionRef.current = sessionRef.current;
    queueMicrotask(() => {
      if (active) {
        setStatus((current) => {
          if (!token || !connected) {
            return "idle";
          }
          return sessionChanged || current === "idle" || current === "ready" || current === "error"
            ? "loading"
            : current;
        });
        setErrorMessage(null);
        setEnvironment(null);
        setPackages([]);
        setLedgerContext(null);
      }
    });
    if (Platform.OS !== "ios" || !connected || !token) {
      return () => {
        active = false;
      };
    }
    Promise.all([getAppTransactionIOS(), fetchIapLedgerContext(token)])
      .then(async ([appTransaction, context]) => {
        const nextEnvironment = parseAppleIapEnvironment(appTransaction?.environment);
        const list = await fetchIapProducts(token, {
          appCode: env.iapAppCode,
          environment: nextEnvironment,
        });
        if (!active) {
          return;
        }
        setEnvironment(nextEnvironment);
        setLedgerContext(context);
        const nextPackages = list
          .filter((item) => item.productType === "CONSUMABLE" && /^[1-9]\d*$/.test(item.starAmount))
          .map((item) => ({
            productId: item.productId,
            stars: item.starAmount,
          }))
          .sort((a, b) => a.stars.length - b.stars.length || a.stars.localeCompare(b.stars));
        setPackages(nextPackages);

        const skus = nextPackages.map((item) => item.productId);
        if (skus.length > 0) {
          await fetchProducts({ skus, type: "in-app" });
        }
        if (active) {
          setStatus((current) => current === "loading" || current === "idle" ? "ready" : current);
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setStatus("error");
        setErrorMessage(getPurchaseErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [connected, token, fetchProducts, reloadKey]);

  useEffect(() => {
    if (Platform.OS !== "ios" || !connected || !token) {
      return;
    }

    let active = true;
    const replay = () => {
      getPendingTransactionsIOS().then((purchases) => {
        if (active) {
          purchases.forEach(handlePurchaseSuccess);
        }
      }).catch(() => {
        // 原生监听器仍可重放交易，下次回到前台时再次补报。
      });
    };
    replay();
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && previousState !== "active") {
        replay();
      }
      previousState = nextState;
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [connected, token, handlePurchaseSuccess, reloadKey]);

  const purchase = useCallback(
    async (productId: string) => {
      if (Platform.OS !== "ios") {
        setStatus("error");
        setErrorMessage("当前仅支持 iOS 内购");
        return;
      }

      if (!token) {
        setStatus("error");
        setErrorMessage("请先登录后再充值");
        return;
      }

      if (!connected) {
        setStatus("error");
        setErrorMessage("苹果内购服务尚未准备好，请稍后重试");
        return;
      }

      if (!environment || purchasingRef.current) {
        return;
      }
      const session = sessionRef.current;
      const isActive = () => session.active && sessionRef.current === session;
      purchasingRef.current = true;
      setErrorMessage(null);
      setStatus("purchasing");

      try {
        // 每次主动购买生成新请求号，仅同一次接口重试复用。
        const clientRequestId = Crypto.randomUUID();
        const currentEnvironment = parseAppleIapEnvironment((await getAppTransactionIOS())?.environment);
        if (currentEnvironment !== environment) {
          throw new Error("苹果购买环境已变化，请刷新充值档位后重试");
        }
        const scope = { appCode: env.iapAppCode, environment };

        let intent;
        try {
          intent = await createPurchaseIntent(
            { productId, clientRequestId },
            token,
            scope,
          );
        } catch (error: unknown) {
          // 并发防重命中时静默重试一次（服务端约定）。
          if (
            error instanceof Error &&
            error.message.includes(FREQUENCY_LIMIT_MESSAGE)
          ) {
            intent = await createPurchaseIntent(
              { productId, clientRequestId },
              token,
              scope,
            );
          } else {
            throw error;
          }
        }

        if (!isActive()) {
          return;
        }
        if (intent.environment !== environment || intent.productId !== productId || intent.productType !== "CONSUMABLE") {
          throw new Error("苹果购买信息已变化，请刷新后重试");
        }
        await requestPurchase({
          type: "in-app",
          request: {
            apple: { sku: productId, appAccountToken: intent.appAccountToken },
          },
        });
      } catch (error: unknown) {
        if (isActive()) {
          setStatus("error");
          setErrorMessage(getPurchaseErrorMessage(error));
        }
      } finally {
        if (isActive()) {
          purchasingRef.current = false;
        }
      }
    },
    [connected, environment, requestPurchase, token],
  );

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setStatus(connected ? "ready" : "idle");
  }, [connected]);

  return {
    connected,
    packages,
    products: products as Product[],
    status,
    errorMessage,
    ledgerContext,
    purchase,
    reload,
    clearError,
  };
}

function useUnavailableStarIap(): UseStarIapResult {
  const [errorMessage, setErrorMessage] = useState<string | null>(
    "苹果内购需要使用 iOS Development Build，Expo Go 暂不支持。",
  );

  const purchase = useCallback(async () => {
    setErrorMessage(
      "苹果内购需要使用 iOS Development Build，Expo Go 暂不支持。",
    );
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  return {
    connected: false,
    packages: [],
    products: [],
    status: "error",
    errorMessage,
    ledgerContext: null,
    purchase,
    reload: clearError,
    clearError,
  };
}

const hasExpoIapNativeModule =
  requireOptionalNativeModule("ExpoIap") !== null;
const useStarIapImplementation = hasExpoIapNativeModule
  ? useNativeStarIap
  : useUnavailableStarIap;

export function useStarIap(options: UseStarIapOptions): UseStarIapResult {
  return useStarIapImplementation(options);
}
