import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrderTransferApplySheet } from "./OrderTransferApplySheet";

const { apply, refresh, toast } = vi.hoisted(() => ({ apply: vi.fn(), refresh: vi.fn(), toast: vi.fn() }));
vi.mock("../order-transfer.api", () => ({ applyOrderTransfer: apply, fetchTransferSupport: vi.fn() }));
vi.mock("../order-query", () => ({ refreshOrdersForRemoteChange: refresh }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: toast }));
vi.mock("@esports/auth", () => ({
  useAuthStore: Object.assign((select: (state: unknown) => unknown) => select({ accessToken: "token", user: { id: "7" } }), {
    getState: () => ({ user: { id: "7" } }),
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: [{ userId: "9", nickname: "售后", onlineStatus: 1 }], isSuccess: true, isError: false, isPending: false }),
}));
vi.mock("@fluentui/react-native-icons", () => ({ Dismiss16Regular: "Icon" }));
vi.mock("react-native", () => ({
  ActivityIndicator: "Loading", Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", TextInput: "TextInput", View: "View",
  StyleSheet: { create: <T,>(value: T) => value }, useWindowDimensions: () => ({ height: 800 }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("@/features/match/components/MatchLinearGradient", () => ({ MatchLinearGradient: "Gradient" }));
vi.mock("@/shared/ui/BottomSheet", () => ({ BottomSheet: "Sheet" }));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
// 原因枚举来自真实模块，时间格式化与此交互测试无关。
vi.mock("../order-detail-format", () => ({ formatOrderTime: vi.fn() }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions[".webp"] = (module) => { module.exports = 1; };
let renderer: ReactTestRenderer;
const close = vi.fn();
beforeEach(async () => {
  vi.resetAllMocks();
  refresh.mockResolvedValue(undefined);
  await act(async () => { renderer = create(<OrderTransferApplySheet orderId="42" onClose={close} />); });
});
afterEach(async () => { await act(async () => renderer.unmount()); });
const submit = () => renderer.root.findAllByType("Pressable" as unknown as ElementType)
  .find((node) => node.props.accessibilityState?.busy !== undefined)!;

describe("转单申请结果同步", () => {
  it.each(["该订单已有未结束的转单流程", "网络连接失败"])("提交返回 %s 后关闭旧申请并刷新订单", async (message) => {
    apply.mockRejectedValueOnce(new Error(message));
    await act(async () => { await submit().props.onPress(); });
    expect(toast).toHaveBeenCalledWith(message);
    expect(close).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledWith(["42"]);
  });

  it("重拉失败仍关闭旧申请并提示手动刷新", async () => {
    apply.mockRejectedValueOnce(new Error("该需求已结束"));
    refresh.mockRejectedValueOnce(new Error("网络异常"));
    await act(async () => { await submit().props.onPress(); });
    expect(close).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledWith("订单刷新失败，请下拉刷新后重试");
  });

  it("成功后关闭申请并刷新订单", async () => {
    apply.mockResolvedValueOnce(undefined);
    await act(async () => { await submit().props.onPress(); });
    expect(apply).toHaveBeenCalledWith({ orderId: "42", customerServiceUserId: "9", reasonCode: "TEMPORARY_UNAVAILABLE", reasonDescription: undefined }, "token");
    expect(close).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledWith(["42"]);
  });
});
