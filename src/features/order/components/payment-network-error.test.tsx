import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRequire } from "node:module";
import type { ElementType, ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderItemModel } from "../order.types";

const { pay, balance, cardDetail, orderDetail } = vi.hoisted(() => ({
  pay: vi.fn(), balance: vi.fn(), cardDetail: vi.fn(), orderDetail: vi.fn(),
}));
vi.mock("../order.api", () => ({ fetchOrderDetail: orderDetail }));
vi.mock("@/features/panxiang-card/panxiang-card.api", () => ({
  CARD_QUERY_KEY: ["panxiang-card"],
  panxiangCardApi: { detail: cardDetail },
}));
vi.mock("@/features/mine/api/companion-order.api", () => ({ payCompanionOrder: pay, fetchStarBalance: balance }));
vi.mock("@/features/match/api/match.api", () => ({ StarNotEnoughError: class extends Error {} }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() }, useIsFocused: () => true, useFocusEffect: () => {} }));
vi.mock("@/features/mine/hooks/use-star-balance", () => ({ useStarBalance: () => 100 }));
vi.mock("@fluentui/react-native-icons", () => ({ Dismiss16Regular: "Icon" }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("@/features/match/components/MatchLinearGradient", () => ({ MatchLinearGradient: "Gradient" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("react-native", () => ({
  Pressable: "Pressable", View: "View", Text: "Text", ScrollView: "ScrollView",
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Modal: "Modal", StyleSheet: { create: <T,>(value: T) => value, absoluteFill: {} },
}));
vi.mock("@/features/panxiang-card/CardTransactionSheet", () => ({
  CardTransactionSheet: () => null,
}));
vi.mock("@/shared/ui/BottomSheet", () => ({
  BottomSheet: ({ children, overlay }: { children: ReactNode; overlay?: ReactNode }) => <>{children}{overlay}</>,
}));
const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions[".png"] = (module) => { module.exports = 1; };
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { StarPaymentPrompt } = await import("./StarPaymentPrompt");
const { StarPaymentSheet } = await import("@/features/mine/components/StarPaymentSheet");
const { AppPrompt } = await import("@/shared/ui/AppPrompt");
const { BottomSheet } = await import("@/shared/ui/BottomSheet");
const { CardTransactionSheet } = await import("@/features/panxiang-card/CardTransactionSheet");
const PressableHost = "Pressable" as unknown as ElementType;
let renderer: ReactTestRenderer;
function createPayment(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return create(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}
beforeEach(() => {
  vi.resetAllMocks();
  balance.mockResolvedValue(100);
  orderDetail.mockResolvedValue({ ...pendingCardOrder, orderStatus: "PENDING_PAY" });
});
afterEach(async () => { if (renderer) { await act(async () => renderer.unmount()); } });

describe.each(["订单", "资料页"])("%s 支付网络异常", (entry) => {
  it("在当前弹层显示错误，恢复按钮，允许重试成功", async () => {
    const onClose = vi.fn();
    const onPaid = vi.fn();
    pay.mockRejectedValueOnce(new Error("网络连接失败")).mockResolvedValueOnce(undefined);
    await act(async () => {
      renderer = createPayment(entry === "订单"
        ? <StarPaymentPrompt item={{ id: "1", totalPrice: "50" } as never} token="test" onClose={onClose} onPaid={onPaid} />
        : <StarPaymentSheet order={{ orderId: 1, total: 50 }} visible token="test" onClose={onClose} onPaid={onPaid} />);
    });
    const button = () => renderer.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === "确认支付")!;
    await act(async () => { await button().props.onPress(); });
    const prompt = renderer.root.findByType(AppPrompt);
    expect(prompt.props.visible).toBe(true);
    expect(prompt.props.inline).toBe(true);
    expect(prompt.props.message).toBe("网络连接失败");
    expect(button().props.disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { prompt.props.onConfirm(); });
    await act(async () => { await button().props.onPress(); });
    expect(onPaid).toHaveBeenCalledOnce();
  });
});

it("订单余额查询失败可在当前弹层重试，恢复支付按钮", async () => {
  balance.mockRejectedValueOnce(new Error("网络异常")).mockResolvedValueOnce(100);
  await act(async () => { renderer = createPayment(<StarPaymentPrompt item={{ id: "1", totalPrice: "50" } as never} token="test" onClose={vi.fn()} onPaid={vi.fn()} />); });
  const prompt = renderer.root.findByType(AppPrompt);
  expect(prompt.props.confirmText).toBe("重试");
  await act(async () => { prompt.props.onConfirm(); });
  expect(balance).toHaveBeenCalledTimes(2);
  const button = renderer.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === "确认支付")!;
  expect(button.props.disabled).toBe(false);
});

it("待支付盼享卡订单按订单绑定方式支付，无需读取账户钻石", async () => {
  const onPaid = vi.fn();
  pay.mockResolvedValueOnce(undefined);
  await act(async () => {
    renderer = createPayment(<StarPaymentPrompt
      item={{ id: "1", totalPrice: "100", payMethodCode: "PANXIANG_CARD", cardName: "盼享卡", cardDeductAmount: 80 } as never}
      token="test"
      onClose={vi.fn()}
      onPaid={onPaid}
    />);
  });
  const button = renderer.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === "确认支付")!;
  expect(button.props.disabled).toBe(false);
  expect(balance).not.toHaveBeenCalled();
  await act(async () => { await button.props.onPress(); });
  expect(pay).toHaveBeenCalledWith(1, "test");
  expect(onPaid).toHaveBeenCalledOnce();
});

const boundCardId = "9007199254740993";
const pendingCardOrder = {
  id: "1",
  payMethodCode: "PANXIANG_CARD",
  userCardId: boundCardId,
  cardName: "盼享卡",
  totalPrice: "5",
  cardDeductAmount: 4.5,
  allowRecharge: true,
} as OrderItemModel;
const boundCard = { userCardId: boundCardId, cardId: "card", cardName: "盼享卡", status: "ACTIVE", onShelf: 1, balance: 2 };

async function openInsufficientCardOrder(order = pendingCardOrder) {
  const onClose = vi.fn();
  const onPaid = vi.fn();
  pay.mockRejectedValueOnce(new Error("盼享卡余额不足"));
  await act(async () => {
    renderer = createPayment(<StarPaymentPrompt
      item={order}
      token="test"
      onClose={onClose}
      onPaid={onPaid}
    />);
  });
  const payButton = () => renderer.root.findAllByType(PressableHost)
    .find((node) => node.props.accessibilityLabel === "确认支付")!;
  await act(async () => { await payButton().props.onPress(); });
  expect(pay).toHaveBeenCalledWith(1, "test");
  expect(orderDetail).toHaveBeenCalledWith(order.id, "test");
  expect(balance).not.toHaveBeenCalled();
  return { onClose, onPaid, payButton };
}

it("卡余额不足时续存原卡，退出续存回到同一笔订单", async () => {
  cardDetail.mockResolvedValueOnce({ ...boundCard, allowRecharge: true });
  const { onClose, onPaid, payButton } = await openInsufficientCardOrder();
  const prompt = renderer.root.findByType(AppPrompt);
  expect(cardDetail).toHaveBeenCalledWith(boundCardId, "test");
  expect(prompt.props.confirmText).toBe("去续存");
  await act(async () => { prompt.props.onConfirm(); });
  const paymentSheet = renderer.root.findByType(BottomSheet);
  expect(paymentSheet.props.visible).toBe(false);
  expect(renderer.root.findAllByType(CardTransactionSheet)).toHaveLength(0);
  await act(async () => { paymentSheet.props.onExited(); });
  const rechargeSheet = renderer.root.findByType(CardTransactionSheet);
  expect(rechargeSheet.props.kind).toBe("recharge");
  expect(rechargeSheet.props.card.userCardId).toBe(boundCardId);
  expect(rechargeSheet.props.visible).toBe(true);
  await act(async () => { rechargeSheet.props.onClose(); });
  expect(rechargeSheet.props.visible).toBe(false);
  await act(async () => { rechargeSheet.props.onExited(); });
  expect(paymentSheet.props.visible).toBe(true);
  expect(pay).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  pay.mockResolvedValueOnce(undefined);
  await act(async () => { await payButton().props.onPress(); });
  expect(onPaid).toHaveBeenCalledOnce();
});

it.each([
  { allowRecharge: false },
  { allowRecharge: true, onShelf: 0 },
  { allowRecharge: true, status: "INVALID" },
])("余额不足且原卡当前不可续存时仅提示支付失败", async (cardState) => {
  cardDetail.mockResolvedValueOnce({ ...boundCard, ...cardState });
  const { onClose, onPaid } = await openInsufficientCardOrder();
  const prompt = renderer.root.findByType(AppPrompt);
  expect(prompt.props.title).toBe("支付失败");
  expect(prompt.props.message).toBe("盼享卡余额不足");
  expect(prompt.props.confirmText).toBe("知道了");
  expect(prompt.props.cancelText).toBeUndefined();
  await act(async () => { prompt.props.onConfirm(); });
  expect(onClose).not.toHaveBeenCalled();
  expect(onPaid).not.toHaveBeenCalled();
  expect(renderer.root.findAllByType(CardTransactionSheet)).toHaveLength(0);
});

it("无法查询续存资格时提示重试", async () => {
  cardDetail.mockRejectedValueOnce(new Error("网络连接失败"));
  await openInsufficientCardOrder();
  const prompt = renderer.root.findByType(AppPrompt);
  expect(prompt.props.title).toBe("支付失败");
  expect(prompt.props.message).toContain("暂时无法查询续存资格，请稍后重试");
});

it("最新订单明确不可续存时仅提示余额不足", async () => {
  orderDetail.mockResolvedValueOnce({ ...pendingCardOrder, allowRecharge: false });
  const { onClose, onPaid } = await openInsufficientCardOrder();
  const prompt = renderer.root.findByType(AppPrompt);
  expect(prompt.props.title).toBe("支付失败");
  expect(prompt.props.message).toBe("盼享卡余额不足");
  expect(prompt.props.confirmText).toBe("知道了");
  expect(cardDetail).not.toHaveBeenCalled();
  await act(async () => { prompt.props.onConfirm(); });
  expect(prompt.props.visible).toBe(false);
  expect(onClose).not.toHaveBeenCalled();
  expect(onPaid).not.toHaveBeenCalled();
  expect(renderer.root.findAllByType(CardTransactionSheet)).toHaveLength(0);
});

it.each([
  { userCardId: undefined, allowRecharge: undefined },
  { allowRecharge: false },
  { userCardId: "旧卡标识" },
])("弹窗订单数据过期时刷新绑定原卡并显示去续存：%j", async (staleFields) => {
  cardDetail.mockResolvedValueOnce({ ...boundCard, allowRecharge: true });
  await openInsufficientCardOrder({ ...pendingCardOrder, ...staleFields });
  expect(orderDetail).toHaveBeenCalledWith("1", "test");
  expect(cardDetail).toHaveBeenCalledWith(boundCardId, "test");
  expect(renderer.root.findByType(AppPrompt).props.confirmText).toBe("去续存");
});

it("最新订单未返回续存开关时通过原卡详情判断", async () => {
  orderDetail.mockResolvedValueOnce({ ...pendingCardOrder, allowRecharge: undefined });
  cardDetail.mockResolvedValueOnce({ ...boundCard, allowRecharge: true });
  await openInsufficientCardOrder();
  expect(cardDetail).toHaveBeenCalledWith(boundCardId, "test");
  expect(renderer.root.findByType(AppPrompt).props.confirmText).toBe("去续存");
});

it("最新订单返回数字原卡标识时仍可查询续存资格", async () => {
  orderDetail.mockResolvedValueOnce({ ...pendingCardOrder, userCardId: 28 });
  cardDetail.mockResolvedValueOnce({ ...boundCard, userCardId: 28, allowRecharge: true });
  await openInsufficientCardOrder({ ...pendingCardOrder, userCardId: undefined });
  expect(cardDetail).toHaveBeenCalledWith(28, "test");
  expect(renderer.root.findByType(AppPrompt).props.confirmText).toBe("去续存");
});

it("刷新订单失败时保留重试机会，不当作不支持续存", async () => {
  orderDetail.mockRejectedValueOnce(new Error("网络连接失败"));
  const { payButton } = await openInsufficientCardOrder();
  const prompt = renderer.root.findByType(AppPrompt);
  expect(prompt.props.message).toContain("暂时无法查询续存资格");
  expect(cardDetail).not.toHaveBeenCalled();
  expect(payButton().props.disabled).toBe(false);
});

it("最新订单仍缺少原卡标识时提示刷新，不当作不支持续存", async () => {
  orderDetail.mockResolvedValueOnce({ ...pendingCardOrder, userCardId: undefined });
  await openInsufficientCardOrder();
  const prompt = renderer.root.findByType(AppPrompt);
  expect(prompt.props.message).toContain("请刷新订单后重试");
  expect(cardDetail).not.toHaveBeenCalled();
});
