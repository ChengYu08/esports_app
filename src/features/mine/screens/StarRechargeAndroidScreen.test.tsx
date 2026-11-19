import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { RechargeConfig } from "@/features/mine/api/recharge.api";

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  alipayOrder: vi.fn(),
  wechatOrder: vi.fn(),
  alipay: vi.fn(),
}));

vi.mock("react-native", () => ({
  ActivityIndicator: "ActivityIndicator",
  Keyboard: { dismiss: vi.fn() },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-router", () => ({ router: {}, useLocalSearchParams: () => ({}) }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: (select: (state: { accessToken: string; user: { starBalance: number } }) => unknown) =>
    select({ accessToken: "token", user: { starBalance: 2100 } }),
}));
vi.mock("@/core/config/env", () => ({ env: {} }));
vi.mock("@/core/config/links", () => ({ APP_LINKS: {} }));
vi.mock("@/features/mine/api/companion-order.api", () => ({
  fetchStarBalance: vi.fn().mockResolvedValue(2100),
}));
vi.mock("@/features/mine/api/recharge.api", () => ({
  fetchRechargeConfig: mocks.config,
  createAppPayOrder: mocks.alipayOrder,
  createPayOrder: mocks.wechatOrder,
}));
vi.mock("@/features/mine/components/WechatPayQrModal", () => ({
  WechatPayQrModal: "WechatPayQrModal",
}));
vi.mock("@/shared/theme/typography", () => ({ getDDinProStyle: () => ({}) }));
vi.mock("@/shared/navigation/open-web-view", () => ({ openInAppWebView: vi.fn() }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "AppPrompt" }));
vi.mock("@/shared/ui/ScreenHeader", () => ({ ScreenHeader: "ScreenHeader" }));
vi.mock("../../../../modules/alipay-payment", () => ({
  default: { payAsync: mocks.alipay },
}));

createRequire(import.meta.url).extensions[".png"] = (module) => {
  module.exports = 1;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { default: StarRechargeAndroidScreen } = await import("./StarRechargeAndroidScreen");

const textHost = "Text" as ElementType;
const qrModalHost = "WechatPayQrModal" as ElementType;
const config: RechargeConfig = {
  allowCustom: true,
  rechargeRatio: "2.3",
  rechargeMaxAmount: "30",
  plans: [{ moneyAmount: 10, starAmount: 23 }],
  channels: [
    { key: "alipay", payChannel: "ALIPAY", payWay: "ALIPAY_APP" },
    { key: "wechat", payChannel: "LIAN_LIAN", payWay: "WECHAT", payTypeEnum: "WECHAT_NATIVE" },
  ],
};
let renderer: ReactTestRenderer;

async function renderScreen(overrides: Partial<RechargeConfig> = {}) {
  mocks.config.mockResolvedValue({ ...config, ...overrides });
  await act(async () => { renderer = create(<StarRechargeAndroidScreen />); });
}

function input() {
  return renderer.root.findByProps({ accessibilityLabel: "输入人民币金额" });
}

function confirmButton() {
  return renderer.root.findByProps({ accessibilityRole: "button" });
}

function screenTexts() {
  return renderer.root.findAllByType(textHost).map((node) => node.children.join(""));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.alipayOrder.mockResolvedValue({ orderStr: "alipay-order" });
  mocks.wechatOrder.mockResolvedValue({ qrCode: "wechat-qr" });
  mocks.alipay.mockResolvedValue({ code: "SUCCESS" });
});

afterEach(() => {
  act(() => renderer?.unmount());
});

it.each(["alipay", "wechat"])("%s 自定义充值以预览的精确钻石数建单", async (channel) => {
  await renderScreen({ plans: [] });
  expect(mocks.config).toHaveBeenCalledWith("token", "ANDROID");
  act(() => input().props.onFocus());
  act(() => input().props.onChangeText("003"));
  expect(input().props.value).toBe("3");
  expect(screenTexts()).toContain("6.9");
  expect(screenTexts()).toContain("确认支付 ¥3");
  act(() => renderer.root.findByProps({ accessibilityLabel: channel }).props.onPress());
  await act(async () => { await confirmButton().props.onPress(); });

  const payOrder = channel === "alipay" ? mocks.alipayOrder : mocks.wechatOrder;
  expect(payOrder).toHaveBeenCalledWith("token", expect.objectContaining({
    moneyAmount: 3,
    starAmount: "6.9",
  }));
  if (channel === "wechat") {
    expect(renderer.root.findByType(qrModalHost).props).toMatchObject({
      visible: true,
      moneyAmount: 3,
      starAmount: "6.9",
    });
  } else {
    expect(mocks.alipay).toHaveBeenCalledWith("alipay-order", false);
  }
});

it("拦截空值及越界金额，重新选择档位后恢复原规格", async () => {
  await renderScreen();
  act(() => input().props.onFocus());
  expect(confirmButton().props.disabled).toBe(true);
  act(() => input().props.onChangeText("1.5"));
  expect(input().props.value).toBe("");
  act(() => input().props.onChangeText("0"));
  expect(screenTexts()).toContain("最少充值 1 元");
  act(() => input().props.onChangeText("31"));
  expect(screenTexts()).toContain("单次充值不能超过 30 元");
  expect(confirmButton().props.disabled).toBe(true);
  act(() => renderer.root.findByProps({ accessibilityLabel: "23 钻石，10 元" }).props.onPress());
  expect(input().props.value).toBe("");
  await act(async () => { await confirmButton().props.onPress(); });
  expect(mocks.alipayOrder).toHaveBeenCalledWith("token", expect.objectContaining({
    moneyAmount: 10,
    starAmount: 23,
  }));
});

it("后端关闭自定义金额时继续显示固定档位", async () => {
  await renderScreen({ allowCustom: false });
  expect(renderer.root.findAllByProps({ accessibilityLabel: "输入人民币金额" })).toHaveLength(0);
  expect(screenTexts()).toContain("确认支付 ¥10");
});
