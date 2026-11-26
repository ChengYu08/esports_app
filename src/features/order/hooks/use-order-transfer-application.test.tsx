import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderItemModel } from "../order.types";
import { useOrderTransferApplication } from "./use-order-transfer-application";

const { refresh, setQueryData, toast, account } = vi.hoisted(() => ({
  refresh: vi.fn(), setQueryData: vi.fn(), toast: vi.fn(), account: { id: "7" },
}));
vi.mock("@/core/query/query-client", () => ({ queryClient: { setQueryData } }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: toast }));
vi.mock("../order-query", () => ({
  refreshOrderAfterAction: refresh,
  orderDetailQueryKey: (id: string, scope: string, userId: string) => ["order-detail", id, scope, userId],
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: Object.assign((select: (state: unknown) => unknown) => select({ accessToken: "token", user: account }), {
    getState: () => ({ user: account }),
  }),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let application: ReturnType<typeof useOrderTransferApplication>;
let renderer: ReactTestRenderer;
function Harness() {
  const value = useOrderTransferApplication();
  useEffect(() => { application = value; });
  return null;
}
beforeEach(async () => {
  vi.resetAllMocks();
  account.id = "7";
  await act(async () => { renderer = create(<Harness />); });
});
afterEach(async () => { await act(async () => renderer.unmount()); });

describe("申请前复核订单状态", () => {
  it("刷新完成前不打开申请，刷新后同步详情并允许申请", async () => {
    let resolve!: (order: OrderItemModel) => void;
    refresh.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    let opening!: Promise<void>;
    await act(async () => { opening = application.openTransferApplication("42"); });
    expect(application.transferApplyId).toBeUndefined();
    expect(refresh).toHaveBeenCalledWith("42", "token", "7");
    const fresh: OrderItemModel = {
      id: "42", status: "waitingService", statusLabel: "待服务", sellerName: "老板", sellerAvatar: 1,
      serviceName: "陪玩", gameName: "游戏", unitPrice: "30", quantity: 1, totalPrice: "30",
      actions: [{ key: "transferApply", label: "转单申请", variant: "secondary" }],
    };
    await act(async () => { resolve(fresh); await opening; });
    expect(application.transferApplyId).toBe("42");
    expect(setQueryData).toHaveBeenCalledWith(["order-detail", "42", "accept", "7"], fresh);
    await act(async () => { application.closeTransferApplication(); });
    expect(application.transferApplyId).toBeUndefined();
  });

  it.each(["PENDING", "IN_PROGRESS", "TIMED_OUT", "SUCCEEDED"])("旧入口遇到 %s 时保持关闭并同步新状态", async (status) => {
    const fresh = { id: "42", actions: [], orderTransferInfo: { status } };
    refresh.mockResolvedValueOnce(fresh);
    await act(async () => { await application.openTransferApplication("42"); });
    expect(application.transferApplyId).toBeUndefined();
    expect(setQueryData).toHaveBeenCalledWith(["order-detail", "42", "accept", "7"], fresh);
    expect(toast).toHaveBeenCalledWith(status === "TIMED_OUT" ? "转单已超时，页面已刷新" : "订单状态已更新，当前无法申请转单");
  });

  it("获取最新状态失败时保持关闭，并允许重试", async () => {
    refresh.mockRejectedValueOnce(new Error("网络异常"));
    await act(async () => { await application.openTransferApplication("42"); });
    expect(application.transferApplyId).toBeUndefined();
    expect(setQueryData).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("获取订单最新状态失败，请刷新后重试");
    refresh.mockResolvedValueOnce({ actions: [{ key: "transferApply" }] });
    await act(async () => { await application.openTransferApplication("42"); });
    expect(application.transferApplyId).toBe("42");
  });

  it("连续点击只复核一次，账号切换后不打开旧申请", async () => {
    let resolve!: (order: unknown) => void;
    refresh.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    let opening!: Promise<void>;
    await act(async () => {
      opening = application.openTransferApplication("42");
      await application.openTransferApplication("42");
    });
    expect(refresh).toHaveBeenCalledOnce();
    account.id = "8";
    await act(async () => { resolve({ actions: [{ key: "transferApply" }] }); await opening; });
    expect(application.transferApplyId).toBeUndefined();
    expect(setQueryData).not.toHaveBeenCalled();
  });
});
