import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { QuickMatchPaymentPreview } from "@/features/match/api/match.types";
import type { ConfirmPayDeps, ConfirmPayState } from "@/features/match/quick-match-confirm-pay";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  focus: null as (() => void) | null,
  pay: vi.fn<(state: ConfirmPayState, deps: ConfirmPayDeps) => Promise<ConfirmPayState>>(),
  preview: vi.fn(),
  starBalance: vi.fn(),
  invalidateQueries: vi.fn(),
}));
vi.mock("expo-router", () => ({
  router: { push: mocks.push },
  useFocusEffect: (callback: () => void) => { mocks.focus = callback; },
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }) }));
vi.mock("@esports/auth", () => ({ useAuthStore: { getState: () => ({ accessToken: "token" }) } }));
vi.mock("@/features/match/quick-match-confirm-pay", () => ({ confirmQuickMatchPay: mocks.pay }));
vi.mock("@/features/match/api/match.api", () => ({ fetchQuickMatchPaymentPreview: mocks.preview }));
vi.mock("@/features/mine/hooks/use-star-balance", () => ({ useStarBalance: mocks.starBalance }));
vi.mock("@/features/panxiang-card/CardPaymentOptions", () => ({ CardPaymentOptions: () => null }));
vi.mock("@/features/panxiang-card/panxiang-card.api", () => ({ CARD_QUERY_KEY: ["panxiang-card"] }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@fluentui/react-native-icons", () => ({ Dismiss16Regular: "Icon" }));
vi.mock("@/features/match/components/MatchLinearGradient", () => ({ MatchLinearGradient: "Gradient" }));
vi.mock("@/shared/theme/typography", () => ({ getDDinProStyle: () => ({}) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("react-native", () => ({ Pressable: "Pressable", View: "View", Text: "Text", StyleSheet: { create: <T,>(value: T) => value } }));
vi.mock("@/shared/ui/BottomSheet", () => ({ BottomSheet: ({ children, overlay }: { children: ReactNode; overlay: ReactNode }) => <>{children}{overlay}</> }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { MatchPaySheet } = await import("./MatchPaySheet");
const { BottomSheet } = await import("@/shared/ui/BottomSheet");
const { AppPrompt } = await import("@/shared/ui/AppPrompt");
const { CardPaymentOptions } = await import("@/features/panxiang-card/CardPaymentOptions");
const CARD_ID = "9007199254740993";
const ORDERS = [{ orderId: "order1" }];
let renderer: ReactTestRenderer;

function paymentPreview(cardSelected = false): QuickMatchPaymentPreview {
  return {
    totalPrice: 100,
    paymentMethods: [
      { code: "DIAMOND", name: "钻石", balance: 10, discountAmount: 0, payableAmount: 100, selected: !cardSelected },
      { code: "PANXIANG_CARD", name: "盼享卡", userCardId: CARD_ID, balance: 80, discountAmount: 25, payableAmount: 75, selected: cardSelected },
    ],
  };
}

async function renderSheet(preview = paymentPreview()) {
  const onClose = vi.fn();
  const onPaid = vi.fn();
  const onOrdersCreated = vi.fn();
  await act(async () => {
    renderer = create(<MatchPaySheet visible requestNo="QM1" token="token" preview={preview} selectionSnapshot={["g1"]} surchargeSnapshot={0} selectionMatchesSnapshot={() => true} onClose={onClose} onOrdersCreated={onOrdersCreated} onPaid={onPaid} />);
  });
  return { onClose, onPaid, onOrdersCreated };
}

function payButton() {
  return renderer.root.findAll((node) => node.props.accessibilityLabel === "确认支付")[0];
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.focus = null;
  mocks.starBalance.mockReturnValue(10);
});

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer.unmount());
  }
});

it.each([false, true])("钻石充值返回保留支付状态（已建单：%s）并刷新余额", async (ordersCreated) => {
  const pendingState = { ordersCreated, expectedTotal: 100, orders: ordersCreated ? ORDERS : [] };
  mocks.pay.mockImplementationOnce(async (_state, deps) => {
    if (ordersCreated) {
      deps.onOrdersCreated();
    }
    deps.onBalanceInsufficient();
    return pendingState;
  }).mockImplementationOnce(async (state, deps) => {
    deps.onPaid(ORDERS);
    return state;
  });
  const { onClose, onPaid } = await renderSheet();
  await act(async () => { await payButton().props.onPress(); });
  expect(renderer.root.findByType(AppPrompt).props.confirmText).toBe("去充值");
  await act(async () => { renderer.root.findByType(AppPrompt).props.onConfirm(); });
  expect(mocks.push).toHaveBeenCalledWith("/star-recharge");
  expect(onClose).not.toHaveBeenCalled();
  expect(renderer.root.findByType(BottomSheet).props.visible).toBe(false);
  expect(mocks.starBalance).toHaveBeenLastCalledWith("token", false, { initialBalance: 10 });

  mocks.starBalance.mockReturnValue(200);
  await act(async () => { mocks.focus?.(); });
  expect(renderer.root.findByType(BottomSheet).props.visible).toBe(true);
  expect(mocks.starBalance).toHaveBeenLastCalledWith("token", true, { initialBalance: 10 });
  expect(renderer.root.findByType(CardPaymentOptions).props.disabled).toBe(ordersCreated);
  await act(async () => { await payButton().props.onPress(); });
  expect(mocks.pay.mock.calls[1][0]).toEqual(pendingState);
  expect(mocks.pay.mock.calls[1][1]).toMatchObject({ balance: 200, userCardId: undefined });
  expect(onPaid).toHaveBeenCalledWith(ORDERS);
  expect(mocks.invalidateQueries).not.toHaveBeenCalled();
});

it("切换盼享卡后使用卡余额和折后金额支付，保留长卡 ID 并刷新卡缓存", async () => {
  mocks.preview.mockResolvedValue(paymentPreview(true));
  mocks.pay.mockImplementation(async (state, deps) => {
    deps.onPaid(ORDERS);
    return { ...state, ordersCreated: true, orders: ORDERS };
  });
  const { onPaid } = await renderSheet();
  await act(async () => { await renderer.root.findByType(CardPaymentOptions).props.onSelect(CARD_ID); });
  expect(mocks.preview).toHaveBeenCalledWith("QM1", ["g1"], "token", { paymentMethodCode: "PANXIANG_CARD", userCardId: CARD_ID });
  expect(renderer.root.findByType(CardPaymentOptions).props.selectedKey).toBe(CARD_ID);
  expect(mocks.starBalance).toHaveBeenLastCalledWith("token", false, { initialBalance: 10 });
  await act(async () => { await payButton().props.onPress(); });
  expect(mocks.pay.mock.calls[0][0]).toMatchObject({ expectedTotal: 75 });
  expect(mocks.pay.mock.calls[0][1]).toMatchObject({ balance: 80, userCardId: CARD_ID });
  expect(onPaid).toHaveBeenCalledWith(ORDERS);
  expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["panxiang-card"] });
});

it("卡余额不足只提示续充卡，不进入钻石充值或隐藏支付弹窗", async () => {
  mocks.pay.mockImplementation(async (state, deps) => {
    deps.onBalanceInsufficient();
    return state;
  });
  await renderSheet(paymentPreview(true));
  await act(async () => { await payButton().props.onPress(); });
  expect(renderer.root.findByType(AppPrompt).props).toMatchObject({ title: "卡内余额不足", confirmText: "知道了", message: "请续充盼享卡后再支付" });
  await act(async () => { renderer.root.findByType(AppPrompt).props.onConfirm(); });
  expect(mocks.push).not.toHaveBeenCalled();
  expect(renderer.root.findByType(BottomSheet).props.visible).toBe(true);
  expect(renderer.root.findByType(AppPrompt).props.visible).toBe(false);
});

it("切换支付方式期间阻止重复选择、支付和关闭", async () => {
  let resolvePreview!: (value: QuickMatchPaymentPreview) => void;
  mocks.preview.mockReturnValue(new Promise<QuickMatchPaymentPreview>((resolve) => { resolvePreview = resolve; }));
  const { onClose } = await renderSheet();
  let switching!: Promise<void>;
  await act(async () => {
    switching = renderer.root.findByType(CardPaymentOptions).props.onSelect(CARD_ID);
    await payButton().props.onPress();
    renderer.root.findByType(BottomSheet).props.onClose();
  });
  expect(payButton().props.disabled).toBe(true);
  expect(renderer.root.findByType(CardPaymentOptions).props.disabled).toBe(true);
  expect(renderer.root.findByType(BottomSheet).props.dismissOnBackdropPress).toBe(false);
  await act(async () => { await renderer.root.findByType(CardPaymentOptions).props.onSelect(CARD_ID); });
  expect(mocks.preview).toHaveBeenCalledTimes(1);
  expect(mocks.pay).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => {
    resolvePreview(paymentPreview(true));
    await switching;
  });
  expect(payButton().props.disabled).toBe(false);
  expect(renderer.root.findByType(BottomSheet).props.dismissOnBackdropPress).toBe(true);
});
