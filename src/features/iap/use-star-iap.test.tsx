import type { Purchase } from "expo-iap";
import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useStarIap } from "./use-star-iap";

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
  callbacks: { onPurchaseSuccess: null as null | ((purchase: Purchase) => void) },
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
  useIAP: (options: { onPurchaseSuccess: (purchase: Purchase) => void }) => {
    mocks.callbacks.onPurchaseSuccess = options.onPurchaseSuccess;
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

function purchase(id = "apple-1"): Purchase {
  return {
    id, transactionId: id, productId: "stars.60", purchaseToken: "jws", environmentIOS: "Sandbox", purchaseState: "purchased",
  } as Purchase;
}

describe("苹果支付状态和购买生命周期", () => {
  let renderer: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.callbacks.onPurchaseSuccess = null;
    mocks.appState.listener = null;
    mocks.appTransaction.mockResolvedValue({ environment: "Sandbox" });
    mocks.pendingTransactions.mockResolvedValue([]);
    mocks.products.mockResolvedValue([{ productId: "stars.60", starAmount: "60", productType: "CONSUMABLE" }]);
    mocks.ledger.mockResolvedValue({ businessEnvironment: "SANDBOX", starBalance: "60", notice: "测试模式" });
    mocks.intent.mockResolvedValue({ environment: "SANDBOX", productId: "stars.60", productType: "CONSUMABLE", appAccountToken: "account-token" });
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

  it("按 StoreKit 环境查询商品并提供沙箱账本提示", async () => {
    await act(async () => { renderer = create(<Harness />); });
    expect(mocks.products).toHaveBeenCalledWith("token", { appCode: "app-ios", environment: "SANDBOX" });
    expect(latest.status).toBe("ready");
    expect(latest.ledgerContext?.notice).toBe("测试模式");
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

  it("Xcode 本地环境不能发起真实服务端购买", async () => {
    mocks.appTransaction.mockResolvedValueOnce({ environment: "Xcode" });
    await act(async () => { renderer = create(<Harness />); });
    expect(latest.status).toBe("error");
    expect(mocks.products).not.toHaveBeenCalled();
    await act(async () => { await latest.purchase("stars.60"); });
    expect(mocks.intent).not.toHaveBeenCalled();
  });
});
