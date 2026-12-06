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
import {
  getPurchaseAppAccountToken,
  getPurchaseKey,
  parseAppleIapEnvironment,
} from "./apple-star-environment";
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

type PurchaseAttempt = {
  productId: string;
  appAccountToken: string | null;
  phase: "purchasing" | "pending";
};

type StarIapSession = {
  token: string | null;
  active: boolean;
  catalogEnvironment: AppleIapEnvironment | null;
  purchaseAttempt: PurchaseAttempt | null;
  processing: Set<string>;
  pending: Set<string>;
  delivered: Map<string, Purchase>;
  finishing: Set<string>;
  finished: Set<string>;
};

function createSession(token: string | null): StarIapSession {
  return {
    token,
    active: true,
    catalogEnvironment: null,
    purchaseAttempt: null,
    processing: new Set(),
    pending: new Set(),
    delivered: new Map(),
    finishing: new Set(),
    finished: new Set(),
  };
}

/** 当前购买和其他未完成交易的优先级高于任意一笔历史交易的成功回调。 */
function getBusyStatus(session: StarIapSession): StarIapStatus | null {
  if (session.purchaseAttempt) {
    return session.purchaseAttempt.phase;
  }
  for (const key of session.processing) {
    if (!session.delivered.has(key)) {
      return "verifying";
    }
  }
  if (session.pending.size > 0) {
    return "pending";
  }
  return null;
}

function comparePackages(a: StarPackage, b: StarPackage): number {
  return a.stars.length - b.stars.length || a.stars.localeCompare(b.stars);
}

async function readStoreEnvironment(): Promise<AppleIapEnvironment> {
  const transaction = await getAppTransactionIOS().catch(() => null);
  if (transaction?.environment?.toUpperCase() === "XCODE") {
    throw new Error("Xcode 本地测试环境不能发起真实充值");
  }
  return parseAppleIapEnvironment(transaction?.environment);
}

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
  const [ledgerContext, setLedgerContext] = useState<IapLedgerContextVO | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const sessionRef = useRef(createSession(token));
  const catalogSessionRef = useRef<object | null>(null);
  const onDeliveredRef = useRef(onDelivered);
  const onPendingRef = useRef(onPending);

  useEffect(() => {
    const session = createSession(token);
    sessionRef.current = session;
    return () => {
      session.active = false;
    };
  }, [token]);

  useEffect(() => {
    onDeliveredRef.current = onDelivered;
    onPendingRef.current = onPending;
  }, [onDelivered, onPending]);

  const isCurrentSession = useCallback((session: StarIapSession) => (
    session.active && sessionRef.current === session
  ), []);

  const syncStatus = useCallback((session: StarIapSession, fallback: StarIapStatus) => {
    if (isCurrentSession(session)) {
      setStatus(getBusyStatus(session) ?? fallback);
    }
  }, [isCurrentSession]);

  const finishDeliveredTransaction = useCallback(async (
    session: StarIapSession,
    transactionKey: string,
    purchase: Purchase,
  ) => {
    if (!isCurrentSession(session) || session.finished.has(transactionKey) || session.finishing.has(transactionKey)) {
      return;
    }
    session.finishing.add(transactionKey);
    try {
      await finishStoreTransaction({ purchase, isConsumable: true });
      session.finished.add(transactionKey);
    } catch {
      // 到账已确认，结束原生交易失败只保留队列，回前台、查询或下次购买前重试。
    } finally {
      session.finishing.delete(transactionKey);
    }
  }, [isCurrentSession]);

  const handlePurchaseSuccess = useCallback(
    (purchase: Purchase) => {
      const session = sessionRef.current;
      if (!token || !session.active || session.token !== token) {
        return;
      }
      const accountToken = getPurchaseAppAccountToken(purchase);
      const matchesAttempt = accountToken != null && accountToken === session.purchaseAttempt?.appAccountToken;
      if (purchase.purchaseState === "pending") {
        const attempt = session.purchaseAttempt;
        if (attempt && (matchesAttempt || (!accountToken && attempt.productId === purchase.productId))) {
          attempt.phase = "pending";
        } else {
          session.pending.add(`store:${accountToken ?? purchase.productId}`);
        }
        syncStatus(session, "pending");
        return;
      }

      if (purchase.purchaseState !== "purchased") {
        setErrorMessage("苹果交易状态异常");
        syncStatus(session, "error");
        return;
      }

      let transactionKey: string;
      try {
        transactionKey = getPurchaseKey(purchase);
      } catch (error) {
        setErrorMessage(getPurchaseErrorMessage(error));
        syncStatus(session, "error");
        return;
      }
      if (session.processing.has(transactionKey) || session.finished.has(transactionKey)) {
        return;
      }
      if (session.delivered.has(transactionKey)) {
        finishDeliveredTransaction(session, transactionKey, purchase);
        return;
      }
      // 只由同一意图的苹果回调结束等待；requestPurchase 的 Promise 完成不代表购买结束。
      if (matchesAttempt) {
        session.purchaseAttempt = null;
      }
      session.pending.delete(`store:${accountToken ?? purchase.productId}`);
      session.pending.delete(`store:${purchase.productId}`);
      session.pending.delete(transactionKey);
      session.processing.add(transactionKey);
      syncStatus(session, "verifying");
      setErrorMessage(null);
      const isActive = () => isCurrentSession(session);
      let fallback: StarIapStatus = "ready";
      confirmStarTransaction({ purchase, token, appCode: env.iapAppCode, isActive })
        .then(async (result) => {
          if (!result || !isActive()) {
            return;
          }
          if (result.status === "PENDING") {
            session.pending.add(transactionKey);
            fallback = "pending";
            onPendingRef.current?.({ message: result.message });
            return;
          }
          session.delivered.set(transactionKey, purchase);
          fallback = "success";
          syncStatus(session, "success");
          if (!getBusyStatus(session)) {
            onDeliveredRef.current?.();
          }
          fetchIapLedgerContext(token).then((context) => {
            if (isActive()) {
              setLedgerContext(context);
            }
          }).catch(() => {
            // 到账结果已确认，账本展示刷新失败时保留上次值。
          });
          await finishDeliveredTransaction(session, transactionKey, purchase);
        })
        .catch((error: unknown) => {
          fallback = session.delivered.has(transactionKey) ? "success" : "error";
          if (isActive() && fallback === "error" && !session.purchaseAttempt) {
            setErrorMessage(getPurchaseErrorMessage(error));
          }
        })
        .finally(() => {
          session.processing.delete(transactionKey);
          syncStatus(session, fallback);
        });
    },
    [finishDeliveredTransaction, isCurrentSession, syncStatus, token],
  );

  const {
    connected,
    products,
    fetchProducts,
    requestPurchase,
  } = useIAP({
    onPurchaseSuccess: handlePurchaseSuccess,
    onPurchaseError: (error) => {
      const session = sessionRef.current;
      const attempt = session.purchaseAttempt;
      if (!session.active || !attempt || (error.productId && error.productId !== attempt.productId)) {
        return;
      }
      session.purchaseAttempt = null;
      setErrorMessage(getPurchaseErrorMessage(error));
      syncStatus(session, "error");
    },
    onError: (error) => {
      const session = sessionRef.current;
      if (session.active && !getBusyStatus(session)) {
        setErrorMessage(error.message);
        syncStatus(session, "error");
      }
    },
  });

  // 目录使用当前 StoreKit 环境；余额和测试资格由服务端账本接口返回。
  useEffect(() => {
    let active = true;
    const session = sessionRef.current;
    const sessionChanged = catalogSessionRef.current !== session;
    catalogSessionRef.current = session;
    session.catalogEnvironment = null;
    queueMicrotask(() => {
      if (active) {
        setStatus((current) => {
          if (!token || !connected) {
            return "idle";
          }
          const busyStatus = getBusyStatus(sessionRef.current);
          if (busyStatus) {
            return busyStatus;
          }
          return sessionChanged || current === "idle" || current === "ready" || current === "error"
            ? "loading"
            : current;
        });
        setErrorMessage(null);
        setPackages([]);
        setLedgerContext(null);
      }
    });
    if (Platform.OS !== "ios" || !connected || !token) {
      return () => {
        active = false;
      };
    }
    Promise.all([
      readStoreEnvironment(),
      fetchIapLedgerContext(token),
    ])
      .then(async ([environment, context]) => {
        if (!active) {
          return;
        }
        const list = await fetchIapProducts(token, { appCode: env.iapAppCode, environment });
        if (!active) {
          return;
        }
        session.catalogEnvironment = environment;
        setLedgerContext(context);
        const nextPackages = list
          .filter((item) => item.productType === "CONSUMABLE" && /^[1-9]\d*$/.test(item.starAmount))
          .map((item) => ({
            productId: item.productId,
            stars: item.starAmount,
          }))
          .sort(comparePackages);
        setPackages(nextPackages);

        const skus = nextPackages.map((item) => item.productId);
        if (skus.length > 0) {
          await fetchProducts({ skus, type: "in-app" });
        }
        if (active) {
          setStatus((current) => getBusyStatus(sessionRef.current) ?? (
            current === "loading" || current === "idle" ? "ready" : current
          ));
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        syncStatus(sessionRef.current, "error");
        setErrorMessage(getPurchaseErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [connected, token, fetchProducts, reloadKey, syncStatus]);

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

      const session = sessionRef.current;
      if (!isCurrentSession(session) || session.token !== token || getBusyStatus(session)) {
        return;
      }
      const selectedPackage = packages.find((item) => item.productId === productId);
      if (!selectedPackage) {
        setErrorMessage("充值档位已变化，请刷新后重新选择");
        syncStatus(session, "error");
        return;
      }
      const isActive = () => isCurrentSession(session);
      const attempt: PurchaseAttempt = { productId, appAccountToken: null, phase: "purchasing" };
      session.purchaseAttempt = attempt;
      setErrorMessage(null);
      setStatus("purchasing");

      try {
        // 先结束已经到账的遗留交易，避免同一消耗型商品仍在苹果队列时再次付款。
        for (const [key, deliveredPurchase] of session.delivered) {
          if (!session.finished.has(key)) {
            await finishDeliveredTransaction(session, key, deliveredPurchase);
            if (!isActive()) {
              return;
            }
            if (!session.finished.has(key)) {
              session.purchaseAttempt = null;
              setErrorMessage("钻石已到账，苹果订单尚未同步完成，请稍后重试");
              syncStatus(session, "success");
              return;
            }
          }
        }
        const environment = await readStoreEnvironment();
        if (!isActive()) {
          return;
        }
        if (environment !== session.catalogEnvironment) {
          throw new Error("苹果购买环境已变化，请刷新充值档位后重试");
        }
        // 每次主动购买生成新请求号，仅同一次接口重试复用。
        const clientRequestId = Crypto.randomUUID();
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
        if (intent.environment !== environment) {
          throw new Error("苹果购买环境不一致，请刷新充值档位后重试");
        }
        if (intent.productId !== productId || intent.productType !== "CONSUMABLE" || !intent.appAccountToken) {
          throw new Error("苹果购买信息已变化，请刷新后重试");
        }
        if (!/^[1-9]\d*$/.test(intent.starAmount)) {
          throw new Error("充值档位信息异常，请刷新后重试");
        }
        if (intent.starAmount !== selectedPackage.stars) {
          setPackages((current) => current.map((item) => item.productId === productId
            ? { ...item, stars: intent.starAmount }
            : item).sort(comparePackages));
          throw new Error("充值档位数量已更新，请重新确认后购买");
        }
        attempt.appAccountToken = intent.appAccountToken.toLowerCase();
        await requestPurchase({
          type: "in-app",
          request: {
            apple: { sku: productId, appAccountToken: intent.appAccountToken },
          },
        });
      } catch (error: unknown) {
        if (isActive() && session.purchaseAttempt === attempt) {
          session.purchaseAttempt = null;
          setErrorMessage(getPurchaseErrorMessage(error));
          syncStatus(session, "error");
        }
      }
    },
    [connected, finishDeliveredTransaction, isCurrentSession, packages, requestPurchase, syncStatus, token],
  );

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    syncStatus(sessionRef.current, connected ? "ready" : "idle");
  }, [connected, syncStatus]);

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
