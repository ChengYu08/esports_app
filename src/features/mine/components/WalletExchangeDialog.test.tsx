import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import MyDiamondsScreen from "../screens/MyDiamondsScreen";
import { WalletExchangeDialog } from "./WalletExchangeDialog";

const { exchange, invalidateQueries, showSuccessToast, platform, keyboardListeners } = vi.hoisted(() => ({
  exchange: vi.fn(),
  invalidateQueries: vi.fn(),
  showSuccessToast: vi.fn(),
  platform: { OS: "ios" },
  keyboardListeners: new Map<string, (event: { endCoordinates: { height: number; screenY: number } }) => void>(),
}));

vi.mock("@/features/gift/gift.api", () => ({
  exchangeGiftBamboo: exchange,
  GIFT_WALLET_QUERY: ["gift", "wallet"],
}));
vi.mock("@/features/gift/use-gift-wallet", () => ({
  useGiftWallet: () => ({ data: { diamondBalance: 100, bambooBalance: 34.65, availableBamboo: 0, pendingBamboo: 34.65 } }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { accessToken: string; user: { id: string } }) => unknown) => selector({ accessToken: "token", user: { id: "user" } }),
}));
vi.mock("expo-router", () => ({ router: { back: vi.fn(), push: vi.fn() } }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
vi.mock("@/shared/ui/AsyncStates", () => ({ EmptyState: "EmptyState" }));
vi.mock("@/shared/ui/ScreenHeader", () => ({ ScreenHeader: "ScreenHeader" }));
vi.mock("@/shared/ui/app-toast", () => ({ showSuccessToast }));
vi.mock("../wallet-navigation", () => ({ openWalletRecharge: vi.fn() }));
vi.mock("./WalletBalanceCard", () => ({ WalletCurrencyIcon: "Icon", WalletBalanceCard: "WalletBalanceCard" }));
vi.mock("react-native", () => ({
  Keyboard: {
    dismiss: vi.fn(),
    addListener: (event: string, listener: (event: { endCoordinates: { height: number; screenY: number } }) => void) => {
      keyboardListeners.set(event, listener);
      return { remove: () => { keyboardListeners.delete(event); } };
    },
  },
  KeyboardAvoidingView: "KeyboardAvoidingView", Modal: "Modal", Pressable: "Pressable",
  ScrollView: "ScrollView", Text: "Text", TextInput: "TextInput", View: "View",
  Platform: platform,
  StyleSheet: { create: <T,>(styles: T) => styles, absoluteFill: {} },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
const onSuccess = vi.fn();
const host = (name: string) => name as ElementType;

beforeEach(() => {
  vi.clearAllMocks();
  platform.OS = "ios";
  keyboardListeners.clear();
  exchange.mockReset().mockImplementation(async (_token, amount: number) => ({ canExchange: true, bambooAmount: amount, diamondAmount: String(amount) }));
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
});

async function openDialog(balance = 1000) {
  await act(async () => {
    renderer = create(<WalletExchangeDialog balance={balance} token="token" onClose={vi.fn()} onSuccess={onSuccess} />);
  });
}

async function enterQuantity(quantity: string) {
  await act(async () => { renderer.root.findByType(host("TextInput")).props.onChangeText(quantity); });
}

function confirmButton() {
  return renderer.root.findAllByType(host("Pressable")).find((node) => (
    node.findAllByType(host("Text")).some((text) => text.props.children === "确认兑换")
  ))!;
}

function diamondPreview() {
  const icon = renderer.root.findAllByType(host("Icon")).find((node) => node.props.currency === "diamond")!;
  return icon.parent!.findByType(host("Text")).props.children;
}

it.each(["android", "ios"])("%s 输入时底部弹窗启用键盘避让，收起后恢复居中且保留数量", async (os) => {
  platform.OS = os;
  await openDialog();
  await enterQuantity("2");
  const showEvent = os === "ios" ? "keyboardWillShow" : "keyboardDidShow";
  const hideEvent = os === "ios" ? "keyboardWillHide" : "keyboardDidHide";
  await act(async () => { keyboardListeners.get(showEvent)!({ endCoordinates: { height: 320, screenY: 520 } }); });
  const container = renderer.root.findByType(host("KeyboardAvoidingView"));
  expect(["height", "padding", "position"]).toContain(container.props.behavior);
  expect(Object.assign({}, ...container.props.style)).toMatchObject({ justifyContent: "flex-end" });
  expect(renderer.root.findByType(host("TextInput")).props.value).toBe("2");
  expect(diamondPreview()).toBe(200);
  expect(confirmButton().props.disabled).toBe(false);
  await act(async () => { keyboardListeners.get(hideEvent)!({ endCoordinates: { height: 0, screenY: 840 } }); });
  expect(Object.assign({}, ...container.props.style)).toMatchObject({ justifyContent: "center" });
  expect(renderer.root.findByType(host("TextInput")).props.value).toBe("2");
  expect(exchange).not.toHaveBeenCalled();
});

it.each(["android", "ios"])("%s 仅显示外接键盘工具栏时保持弹窗居中", async (os) => {
  platform.OS = os;
  await openDialog();
  const showEvent = os === "ios" ? "keyboardWillShow" : "keyboardDidShow";
  await act(async () => { keyboardListeners.get(showEvent)!({ endCoordinates: { height: 60, screenY: 780 } }); });
  const container = renderer.root.findByType(host("KeyboardAvoidingView"));
  expect(Object.assign({}, ...container.props.style)).toMatchObject({ justifyContent: "center" });
  expect(exchange).not.toHaveBeenCalled();
});

it("钱包分别展示已结算和待结算竹子，兑换额度仅使用已结算余额", async () => {
  await act(async () => { renderer = create(<MyDiamondsScreen />); });
  const card = renderer.root.findAllByType(host("WalletBalanceCard")).find((node) => node.props.currency === "bamboo")!;
  expect(card.props.balance).toBe(0);
  expect(card.props.pendingBalance).toBe(34.65);
  await act(async () => { card.props.onAction(); });
  expect(renderer.root.findByType(WalletExchangeDialog).props.balance).toBe(0);
});

it("占位提示仅在空输入时显示，清空后恢复", async () => {
  await openDialog();
  const placeholders = () => renderer.root.findAllByType(host("Text")).filter((node) => node.props.children === "输入竹子数量");
  expect(placeholders()).toHaveLength(1);
  await enterQuantity("1");
  expect(placeholders()).toHaveLength(0);
  expect(renderer.root.findByType(host("TextInput")).props.value).toBe("1");
  await enterQuantity("");
  expect(placeholders()).toHaveLength(1);
  expect(diamondPreview()).toBe(0);
  expect(confirmButton().props.disabled).toBe(true);
  expect(exchange).not.toHaveBeenCalled();
});

it("钱包收到成功结果后关闭弹窗并提示到账钻石数量", async () => {
  await act(async () => { renderer = create(<MyDiamondsScreen />); });
  const card = renderer.root.findAllByType(host("WalletBalanceCard")).find((node) => node.props.currency === "bamboo")!;
  await act(async () => { card.props.onAction(); });
  await act(async () => { renderer.root.findByType(WalletExchangeDialog).props.onSuccess(100); });
  expect(renderer.root.findAllByType(WalletExchangeDialog)).toHaveLength(0);
  expect(showSuccessToast).toHaveBeenCalledExactlyOnceWith("兑换成功，到账 100 钻石", { duration: 5000 });
});

it.each(["", "0", "000"])("输入 %s 时禁用提交且不请求兑换", async (quantity) => {
  await openDialog();
  await enterQuantity(quantity);
  expect(confirmButton().props.disabled).toBe(true);
  await act(async () => { await confirmButton().props.onPress(); });
  expect(exchange).not.toHaveBeenCalled();
  expect(diamondPreview()).toBe(0);
});

it.each([
  [1, 100],
  [2, 200],
  [4, 488.57],
  [10, 1000],
  [101, 10100],
])("输入 %i、余额 %s 时按每份100兑换，并在成功后刷新钱包", async (quantity, balance) => {
  const amount = quantity * 100;
  await openDialog(balance);
  expect(renderer.root.findAllByType(host("Text")).some((node) => node.props.children === "x100")).toBe(true);
  await enterQuantity(String(quantity));
  expect(diamondPreview()).toBe(amount);
  expect(JSON.stringify(renderer.toJSON())).not.toContain("兑换数量须为100起兑的整数倍");
  expect(confirmButton().props.disabled).toBe(false);
  await act(async () => { await confirmButton().props.onPress(); });
  expect(exchange).toHaveBeenNthCalledWith(1, "token", amount, true);
  expect(exchange).toHaveBeenNthCalledWith(2, "token", amount);
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["gift", "wallet", "token"] });
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["gift", "wallet-details", "token"] });
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["pay", "starBalance", "token"] });
  expect(onSuccess).not.toHaveBeenCalled();
  const modal = renderer.root.findByType(host("Modal"));
  expect(modal.props.visible).toBe(false);
  await act(async () => { modal.props.onDismiss(); modal.props.onDismiss(); });
  expect(onSuccess).toHaveBeenCalledExactlyOnceWith(amount);
});

it("Android 兑换成功无需等待 iOS 专属关闭事件", async () => {
  platform.OS = "android";
  await openDialog();
  await enterQuantity("1");
  await act(async () => { await confirmButton().props.onPress(); });
  expect(onSuccess).toHaveBeenCalledExactlyOnceWith(100);
});

it("未成功兑换时关闭弹窗不触发成功提示", async () => {
  await openDialog();
  await act(async () => { renderer.root.findByType(host("Modal")).props.onDismiss(); });
  expect(onSuccess).not.toHaveBeenCalled();
});

it.each([
  [99.99, "1", 100],
  [100, "2", 200],
  [199.99, "2", 200],
  [488.57, "5", 500],
  [488.57, "10", 1000],
] as const)("余额 %s、输入 %s 时按实际所需 %s 竹子拦截兑换", async (balance, quantity, amount) => {
  await openDialog(balance);
  await enterQuantity(quantity);
  expect(diamondPreview()).toBe(amount);
  expect(confirmButton().props.disabled).toBe(true);
  expect(JSON.stringify(renderer.toJSON())).toContain("竹子余额不足");
  await act(async () => { await confirmButton().props.onPress(); });
  expect(exchange).not.toHaveBeenCalled();
});

it("服务端预览拒绝时不执行实际兑换", async () => {
  exchange.mockResolvedValueOnce({ canExchange: false, blockReason: "兑换前需完成实名认证" });
  await openDialog();
  await enterQuantity("1");
  await act(async () => { await confirmButton().props.onPress(); });
  expect(exchange).toHaveBeenCalledExactlyOnceWith("token", 100, true);
  expect(onSuccess).not.toHaveBeenCalled();
  expect(JSON.stringify(renderer.toJSON())).toContain("兑换前需完成实名认证");
});

it.each(["1.5", "-1", "1e3", "abc"])("拒绝非整数输入 %s，保留之前的有效数量", async (quantity) => {
  await openDialog();
  await enterQuantity("2");
  await enterQuantity(quantity);
  expect(renderer.root.findByType(host("TextInput")).props.value).toBe("2");
  expect(diamondPreview()).toBe(200);
  expect(exchange).not.toHaveBeenCalled();
});

it("成功提示使用服务端实际到账数量，不将返回结果再次乘100", async () => {
  exchange.mockResolvedValue({ canExchange: true, diamondAmount: "1000" });
  await openDialog();
  await enterQuantity("10");
  await act(async () => { await confirmButton().props.onPress(); });
  await act(async () => { renderer.root.findByType(host("Modal")).props.onDismiss(); });
  expect(onSuccess).toHaveBeenCalledExactlyOnceWith(1000);
});
