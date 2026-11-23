import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ push: vi.fn(), focus: null as (() => void) | null, pay: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push: mocks.push }, useFocusEffect: (callback: () => void) => { mocks.focus = callback; } }));
vi.mock("@/features/match/quick-match-confirm-pay", () => ({ confirmQuickMatchPay: mocks.pay }));
vi.mock("@/features/mine/hooks/use-star-balance", () => ({ useStarBalance: () => 10 }));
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
let renderer: ReactTestRenderer;
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); vi.clearAllMocks(); });

it("余额不足充值返回后保留已建订单并继续支付", async () => {
  const onClose = vi.fn();
  const onPaid = vi.fn();
  const orders = [{ orderId: "order1" }];
  mocks.pay.mockImplementationOnce(async (_state, deps) => {
    deps.onOrdersCreated();
    deps.onBalanceInsufficient();
    return { ordersCreated: true, expectedTotal: 100, orders };
  }).mockImplementationOnce(async (state, deps) => { deps.onPaid(state.orders); return state; });
  await act(async () => {
    renderer = create(<MatchPaySheet visible requestNo="QM1" token="token" preview={{ totalPrice: 100, paymentMethods: [] } as never} selectionSnapshot={["g1"]} surchargeSnapshot={0} selectionMatchesSnapshot={() => true} onClose={onClose} onOrdersCreated={vi.fn()} onPaid={onPaid} />);
  });
  const payButton = () => renderer.root.findAll((node) => node.props.accessibilityLabel === "确认支付")[0];
  await act(async () => { await payButton().props.onPress(); });
  await act(async () => { renderer.root.findByType(AppPrompt).props.onConfirm(); });
  expect(mocks.push).toHaveBeenCalledWith("/star-recharge");
  expect(onClose).not.toHaveBeenCalled();
  expect(renderer.root.findByType(BottomSheet).props.visible).toBe(false);
  await act(async () => { mocks.focus?.(); });
  expect(renderer.root.findByType(BottomSheet).props.visible).toBe(true);
  await act(async () => { await payButton().props.onPress(); });
  expect(mocks.pay.mock.calls[1][0]).toMatchObject({ ordersCreated: true, orders });
  expect(onPaid).toHaveBeenCalledWith(orders);
});
