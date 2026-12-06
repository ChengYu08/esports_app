import type { Purchase, PurchaseError } from "expo-iap";
import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useStarIap } from "./use-star-iap";
import type { IapTransactionResultVO } from "./apple-star.api";

const mocks = vi.hoisted(() => ({
  appTransaction: vi.fn(),
  pendingTransactions: vi.fn(),
  products: vi.fn(),
  intent: vi.fn(),
  ledger: vi.fn(),
  confirm: vi.fn(),
  finish: vi.fn(),
  requestPurchase: vi.fn(),
  fetchProducts: vi.fn(),
  uuid: vi.fn(),
  callbacks: {
    onPurchaseSuccess: null as null | ((purchase: Purchase) => void),
    onPurchaseError: null as null | ((error: PurchaseError) => void),
  },
  appState: { listener: null as null | ((state: string) => void) },
}));

vi.mock("expo-crypto", () => ({ randomUUID: mocks.uuid }));
vi.mock("expo", () => ({ requireOptionalNativeModule: () => ({}) }));
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, listener: (state: string) => void) => {
      mocks.appState.listener = listener;
      return { remove: () => { mocks.appState.listener = null; } };
    },
  },
}));
vi.mock("@/core/config/env", () => ({ env: { iapAppCode: "app-ios" } }));
vi.mock("expo-iap", () => ({
  ErrorCode: { UserCancelled: "user-cancelled" },
  finishTransaction: mocks.finish,
  getAppTransactionIOS: mocks.appTransaction,
  getPendingTransactionsIOS: mocks.pendingTransactions,
  useIAP: (options: {
    onPurchaseSuccess: (purchase: Purchase) => void;
    onPurchaseError: (error: PurchaseError) => void;
  }) => {
    mocks.callbacks.onPurchaseSuccess = options.onPurchaseSuccess;
    mocks.callbacks.onPurchaseError = options.onPurchaseError;
    return {
      connected: true, products: [], fetchProducts: mocks.fetchProducts, requestPurchase: mocks.requestPurchase,
    };
  },
}));
vi.mock("./apple-star.api", () => ({
  createPurchaseIntent: mocks.intent,
  fetchIapProducts: mocks.products,
  fetchIapLedgerContext: mocks.ledger,
}));
vi.mock("./confirm-star-transaction", () => ({ confirmStarTransaction: mocks.confirm }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let latest: ReturnType<typeof useStarIap>;
function Harness({ token = "token", onDelivered = vi.fn(), onPending = vi.fn() }: {
  token?: string;
  onDelivered?: () => void;
  onPending?: (result: { message?: string }) => void;
}) {
  const result = useStarIap({ token, onDelivered, onPending });
  useEffect(() => {
    latest = result;
  }, [result]);
  return null;
}

function purchase(id = "apple-1", appAccountToken = "account-token"): Purchase {
  return {
    id, transactionId: id, productId: "stars.60", appAccountToken, purchaseToken: "jws", environmentIOS: "Sandbox", purchaseState: "purchased",
  } as Purchase;
}

describe("苹果支付状态和购买生命周期", () => {
  let renderer: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.callbacks.onPurchaseSuccess = null;
    mocks.callbacks.onPurchaseError = null;
    mocks.appState.listener = null;
    mocks.appTransaction.mockResolvedValue({ environment: "Sandbox" });
    mocks.pendingTransactions.mockResolvedValue([]);
    mocks.products.mockResolvedValue([{ productId: "stars.60", starAmount: "60", productType: "CONSUMABLE" }]);
    mocks.ledger.mockResolvedValue({ businessEnvironment: "SANDBOX", starBalance: "60", notice: "测试模式" });
    mocks.intent.mockResolvedValue({ intentNo: "intent-1", environment: "SANDBOX", productId: "stars.60", productType: "CONSUMABLE", starAmount: "60", appAccountToken: "account-token" });
    mocks.confirm.mockResolvedValue({ status: "PENDING", paymentId: "1", message: "请联系客服核对" });
    mocks.finish.mockResolvedValue(undefined);
    mocks.requestPurchase.mockResolvedValue(undefined);
    let requestId = 0;
    mocks.uuid.mockImplementation(() => `request-${++requestId}`);
  });

  afterEach(async () => {
    if (renderer) {
      await act(async () => { renderer?.unmount(); });
    }
    renderer = undefined;
  });

  it.each(["Sandbox", "Production"])("按 StoreKit 的 %s 环境查询商品和创建意图", async (storeEnvironment) => {
    const environment = storeEnvironment.toUpperCase();
    mocks.appTransaction.mockResolvedValue({ environment: storeEnvironment });
    mocks.intent.mockResolvedValue({ environment, productId: "stars.60", productType: "CONSUMABLE", starAmount: "60", appAccountToken: "account-token" });
    await act(async () => { renderer = create(<Harness />); });
    const scope = { appCode: "app-ios", environment };
    expect(mocks.products).toHaveBeenCalledWith("token", scope);
    expect(latest.status).toBe("ready");
    expect(latest.ledgerContext?.notice).toBe("测试模式");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.intent).toHaveBeenCalledWith(expect.objectContaining({ productId: "stars.60" }), "token", scope);
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
  });

  it("PENDING 保持处理中并原样展示服务端提示，不 finish 或触发到账", async () => {
    const onDelivered = vi.fn();
    const onPending = vi.fn();
    await act(async () => { renderer = create(<Harness onDelivered={onDelivered} onPending={onPending} />); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    expect(latest.status).toBe("pending");
    expect(onPending).toHaveBeenCalledWith({ message: "请联系客服核对" });
    expect(mocks.finish).not.toHaveBeenCalled();
    expect(onDelivered).not.toHaveBeenCalled();
  });

  it("只有到账后才 finish，同一原生交易的重复回调只交付一次", async () => {
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "1", appleTransactionId: "apple-1" });
    const onDelivered = vi.fn();
    await act(async () => { renderer = create(<Harness onDelivered={onDelivered} />); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    expect(latest.status).toBe("success");
    expect(mocks.finish).toHaveBeenCalledExactlyOnceWith({ purchase: purchase(), isConsumable: true });
    expect(onDelivered).toHaveBeenCalledTimes(1);
  });

  it("连续购买同一档位生成新请求号，appAccountToken 原样交给 StoreKit", async () => {
    mocks.confirm.mockResolvedValue({ status: "DELIVERED" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.intent.mock.calls.map((call) => call[0].clientRequestId)).toEqual(["request-1", "request-2"]);
    expect(mocks.requestPurchase).toHaveBeenCalledWith({ type: "in-app", request: { apple: { sku: "stars.60", appAccountToken: "account-token" } } });
  });

  it("同一次创建意图的重试沿用原请求号", async () => {
    mocks.intent.mockRejectedValueOnce(new Error("操作过于频繁"));
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.intent).toHaveBeenCalledTimes(2);
    expect(mocks.intent.mock.calls[0]).toEqual(mocks.intent.mock.calls[1]);
  });

  it("换账号后旧的异步结果不能 finish 或弹成功", async () => {
    let resolveConfirmation: (value: { status: string }) => void = () => {};
    mocks.confirm.mockImplementationOnce(() => new Promise((resolve) => { resolveConfirmation = resolve; }));
    const onDelivered = vi.fn();
    await act(async () => { renderer = create(<Harness onDelivered={onDelivered} />); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    await act(async () => { renderer?.update(<Harness token="other-token" onDelivered={onDelivered} />); });
    await act(async () => { resolveConfirmation({ status: "DELIVERED" }); });
    expect(mocks.finish).not.toHaveBeenCalled();
    expect(onDelivered).not.toHaveBeenCalled();
    expect(latest.status).toBe("ready");
  });

  it("目录保留大额星钻字符串并按整数大小排序，避免金额精度丢失", async () => {
    mocks.products.mockResolvedValueOnce([
      { productId: "stars.big", starAmount: "9007199254740993", productType: "CONSUMABLE" },
      { productId: "stars.100", starAmount: "100", productType: "CONSUMABLE" },
      { productId: "stars.60", starAmount: "60", productType: "CONSUMABLE" },
    ]);
    await act(async () => { renderer = create(<Harness />); });
    expect(latest.packages.map((item) => item.stars)).toEqual(["60", "100", "9007199254740993"]);
  });

  it("页面挂载和应用回到前台均重放未结束交易", async () => {
    await act(async () => { renderer = create(<Harness />); });
    mocks.pendingTransactions.mockResolvedValueOnce([purchase()]);
    await act(async () => {
      mocks.appState.listener?.("background");
      mocks.appState.listener?.("active");
    });
    expect(mocks.pendingTransactions).toHaveBeenCalledTimes(2);
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({ purchase: purchase(), token: "token" }));
    expect(latest.status).toBe("pending");
  });

  it("明确的 Xcode 本地环境不能创建真实服务端购买意图", async () => {
    mocks.appTransaction.mockResolvedValue({ environment: "Xcode" });
    await act(async () => { renderer = create(<Harness />); });
    expect(latest.status).toBe("error");
    expect(mocks.products).not.toHaveBeenCalled();
    expect(mocks.intent).not.toHaveBeenCalled();
  });

  it.each([null, new Error("安装凭据暂不可读")])("安装环境不可读时提示重试，恢复后可加载档位 %#", async (appTransaction) => {
    if (appTransaction instanceof Error) {
      mocks.appTransaction.mockRejectedValue(appTransaction);
    } else {
      mocks.appTransaction.mockResolvedValue(appTransaction);
    }
    await act(async () => { renderer = create(<Harness />); });
    expect(latest.status).toBe("error");
    expect(latest.errorMessage).toContain("苹果购买环境");
    expect(mocks.products).not.toHaveBeenCalled();
    mocks.appTransaction.mockResolvedValue({ environment: "Sandbox" });
    await act(async () => { latest.reload(); });
    expect(latest.status).toBe("ready");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
    expect(latest.status).toBe("purchasing");
  });

  it("目录加载后 StoreKit 环境发生变化时要求刷新档位", async () => {
    await act(async () => { renderer = create(<Harness />); });
    mocks.appTransaction.mockResolvedValue({ environment: "Production" });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.intent).not.toHaveBeenCalled();
    expect(latest.errorMessage).toContain("刷新");
  });

  it("购买意图环境与商品目录不同会阻止付款", async () => {
    mocks.intent.mockResolvedValue({ intentNo: "intent-1", environment: "PRODUCTION", productId: "stars.60", productType: "CONSUMABLE", starAmount: "60", appAccountToken: "account-token" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).not.toHaveBeenCalled();
  });

  it("意图发钻数量改变时更新档位，重新确认前不拉起支付", async () => {
    mocks.intent.mockResolvedValue({ intentNo: "intent-1", environment: "SANDBOX", productId: "stars.60", productType: "CONSUMABLE", starAmount: "30", appAccountToken: "account-token" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).not.toHaveBeenCalled();
    expect(latest.errorMessage).toContain("重新确认");
    expect(latest.packages[0].stars).toBe("30");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
  });

  it("服务端已到账但结束原生交易失败时仍显示成功并刷新余额", async () => {
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "1", appleTransactionId: "apple-1" });
    mocks.finish.mockRejectedValueOnce(new Error("结束原生交易失败"));
    const onDelivered = vi.fn();
    await act(async () => { renderer = create(<Harness onDelivered={onDelivered} />); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    expect(latest.status).toBe("success");
    expect(onDelivered).toHaveBeenCalledTimes(1);
    expect(mocks.ledger).toHaveBeenCalledTimes(2);

    mocks.pendingTransactions.mockResolvedValueOnce([purchase()]);
    await act(async () => {
      mocks.appState.listener?.("background");
      mocks.appState.listener?.("active");
    });
    expect(mocks.finish).toHaveBeenCalledTimes(2);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(onDelivered).toHaveBeenCalledTimes(1);
    expect(latest.status).toBe("success");
  });

  it("已到账交易尚未清理时再次购买只重试清理，不创建新意图", async () => {
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "1", appleTransactionId: "apple-1" });
    mocks.finish.mockRejectedValue(new Error("苹果服务暂不可用"));
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(latest.status).toBe("success");
    expect(latest.errorMessage).toContain("已到账");
    expect(mocks.intent).not.toHaveBeenCalled();
    expect(mocks.requestPurchase).not.toHaveBeenCalled();

    mocks.finish.mockResolvedValue(undefined);
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.intent).toHaveBeenCalledTimes(1);
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
  });

  it("多笔补单中仍有一笔处理中时，另一笔到账不能解锁购买", async () => {
    mocks.confirm.mockResolvedValueOnce({ status: "PENDING", paymentId: "1", message: "处理中" });
    mocks.confirm.mockResolvedValueOnce({ status: "DELIVERED", paymentId: "2", appleTransactionId: "old-apple" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase("old-apple", "old-token")); });
    expect(latest.status).toBe("pending");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).not.toHaveBeenCalled();
  });

  it("尚未收到苹果结果时重复点击不能创建第二笔购买", async () => {
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.intent).toHaveBeenCalledTimes(1);
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
  });

  it("旧交易到账不能解锁正在等待苹果结果的新购买", async () => {
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "1", appleTransactionId: "old-apple" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase("old-apple", "old-token")); });
    expect(latest.status).toBe("purchasing");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
  });

  it("旧交易到账不能解锁正在验单的新购买", async () => {
    let resolveCurrent: (result: IapTransactionResultVO) => void = () => {};
    mocks.confirm.mockImplementationOnce(() => new Promise((resolve) => { resolveCurrent = resolve; }));
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "2", appleTransactionId: "old-apple" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase("old-apple", "old-token")); });
    expect(latest.status).toBe("verifying");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
    await act(async () => { resolveCurrent({ status: "DELIVERED", paymentId: "1", appleTransactionId: "apple-1" }); });
    expect(latest.status).toBe("success");
  });

  it("用户取消购买后可以重新购买", async () => {
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    await act(async () => { mocks.callbacks.onPurchaseError?.({ code: "user-cancelled", message: "已取消", productId: "stars.60" } as PurchaseError); });
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(2);
  });

  it("等待批准回调缺少 Token 时仍保留购买锁，批准到账后恢复", async () => {
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "1", appleTransactionId: "apple-1" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    const awaitingApproval = { ...purchase(), appAccountToken: undefined, purchaseToken: undefined, purchaseState: "pending" } as Purchase;
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(awaitingApproval); });
    expect(latest.status).toBe("pending");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(1);
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    expect(latest.status).toBe("success");
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.requestPurchase).toHaveBeenCalledTimes(2);
  });

  it("历史等待批准回调缺少 Token 时，后续完整交易能清除等待状态", async () => {
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "1", appleTransactionId: "apple-1" });
    await act(async () => { renderer = create(<Harness />); });
    const awaitingApproval = { ...purchase(), appAccountToken: undefined, purchaseToken: undefined, purchaseState: "pending" } as Purchase;
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(awaitingApproval); });
    expect(latest.status).toBe("pending");
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(purchase()); });
    expect(latest.status).toBe("success");
  });

  it("原生缺少环境和账号字段时从 JWS 匹配本次意图并继续验单", async () => {
    const payload = Buffer.from(JSON.stringify({ appAccountToken: "account-token", environment: "Sandbox" })).toString("base64url");
    const nativePurchase = { ...purchase(), appAccountToken: undefined, environmentIOS: undefined, purchaseToken: `header.${payload}.signature` } as Purchase;
    mocks.confirm.mockResolvedValue({ status: "DELIVERED", paymentId: "1", appleTransactionId: "apple-1" });
    await act(async () => { renderer = create(<Harness />); });
    await act(async () => { await latest.purchase("stars.60"); });
    await act(async () => { mocks.callbacks.onPurchaseSuccess?.(nativePurchase); });
    expect(latest.status).toBe("success");
    expect(mocks.finish).toHaveBeenCalledTimes(1);
  });
});
