import { useAuthStore } from "@esports/auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { acceptOrderWithTeam, acceptTransferTaskWithTeam, useOrderAcceptance } from "../order-acceptance";
import { OrderAcceptanceHost } from "./OrderAcceptanceHost";

const { candidates, accept, search } = vi.hoisted(() => ({ candidates: vi.fn(), accept: vi.fn(), search: vi.fn() }));
vi.mock("@esports/auth", async () => {
  const { create } = await import("zustand");
  return { useAuthStore: create(() => ({ accessToken: "token", user: { id: "1" } })) };
});
vi.mock("../order.api", () => ({ fetchMultiCompanionCandidates: candidates, acceptOrder: accept }));
vi.mock("../order-transfer.api", () => ({ respondToTransferTask: vi.fn() }));
vi.mock("@/features/search/api/search.api", () => ({ searchUsers: search }));
vi.mock("./OrderMultiCompanionSheet", () => ({ OrderMultiCompanionSheet: "Sheet" }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
let client: QueryClient;
const sheet = () => renderer.root.findByType("Sheet" as ElementType);
const tick = async () => {
  await act(async () => { await vi.advanceTimersByTimeAsync(350); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
};
const mount = async () => {
  client = new QueryClient();
  await act(async () => { renderer = create(<QueryClientProvider client={client}><OrderAcceptanceHost /></QueryClientProvider>); });
  await tick();
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  useAuthStore.setState({ accessToken: "token" });
});
afterEach(async () => {
  await act(async () => {
    useOrderAcceptance.getState().selection?.finish(false);
    renderer?.unmount();
  });
  client?.clear();
  vi.useRealTimers();
});

it("过滤本人及重复候选，确认提交后关闭全局弹窗", async () => {
  candidates.mockResolvedValue([{ userId: 1 }, { userId: 2 }, { userId: 2 }, { userId: 3 }]);
  const pending = acceptOrderWithTeam({ id: "42", multiCompanion: true, multiCompanionCount: 3 }, "token");
  await mount();
  expect(sheet().props.candidates).toEqual([{ userId: 2 }, { userId: 3 }]);
  expect(sheet().props.confirmLabel).toBe("确认并接单");
  await act(async () => { await sheet().props.onConfirm([2, 3]); });
  await expect(pending).resolves.toBe(true);
  expect(accept).toHaveBeenCalledExactlyOnceWith("42", "token", [2, 3]);
  expect(renderer.toJSON()).toBeNull();
});

it("候选加载失败可重试，重试前不接单", async () => {
  candidates.mockRejectedValueOnce(new Error("候选加载失败")).mockResolvedValueOnce([{ userId: 2 }]);
  const pending = acceptOrderWithTeam({ id: "42", multiCompanion: true, multiCompanionCount: 2 }, "token");
  await mount();
  expect(sheet().props.loadError).toBe("候选加载失败");
  expect(accept).not.toHaveBeenCalled();
  await act(async () => { sheet().props.onRetry(); });
  await tick();
  expect(sheet().props.loadError).toBeUndefined();
  expect(sheet().props.candidates).toEqual([{ userId: 2 }]);
  await act(async () => { sheet().props.onClose(); });
  await expect(pending).resolves.toBe(false);
});

it("退出或切换登录会关闭选人并释放入口等待", async () => {
  candidates.mockResolvedValue([]);
  const pending = acceptOrderWithTeam({ id: "42", multiCompanion: true, multiCompanionCount: 2 }, "token");
  await mount();
  await act(async () => { useAuthStore.setState({ accessToken: "other-token" }); });
  await expect(pending).resolves.toBe(false);
  expect(renderer.toJSON()).toBeNull();
  expect(accept).not.toHaveBeenCalled();
});

it("转单搜索防抖、分页，清空关键词后不展示上一批候选", async () => {
  search.mockResolvedValueOnce({ items: [{ userId: 1 }, { userId: 2 }], hasMore: true, nextPage: 2 })
    .mockResolvedValueOnce({ items: [{ userId: 3 }], hasMore: false, nextPage: 3 });
  const pending = acceptTransferTaskWithTeam({ orderId: "42", transferId: "9", roundId: "10", taskStatus: "PENDING", companionClubId: "8", multiCompanion: true, multiCompanionCount: 3 }, "token");
  await mount();
  expect(search).not.toHaveBeenCalled();
  expect(candidates).not.toHaveBeenCalled();
  await act(async () => { sheet().props.onSearchChange("陪玩"); });
  expect(search).not.toHaveBeenCalled();
  await tick();
  expect(search).toHaveBeenCalledWith("陪玩", 1, 20, expect.anything(), "8");
  expect(sheet().props.candidates).toEqual([{ userId: 2 }]);
  await act(async () => { sheet().props.onLoadMore(); });
  await tick();
  expect(sheet().props.candidates).toEqual([{ userId: 2 }, { userId: 3 }]);
  await act(async () => { sheet().props.onSearchChange(""); });
  expect(sheet().props.candidates).toEqual([]);
  await act(async () => { sheet().props.onClose(); });
  await expect(pending).resolves.toBe(false);
});
