import { router } from "expo-router";
import type { ElementType } from "react";
import { createRequire } from "node:module";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OrderTransferTaskList } from "./OrderTransferTaskList";

const { query, scroll, refetch, toast, acceptTeam, rejectTask } = vi.hoisted(() => ({
  query: { data: { pages: [{ items: [] as unknown[] }] }, isFetching: false, isError: false, hasNextPage: false },
  scroll: vi.fn(), refetch: vi.fn(), toast: vi.fn(), acceptTeam: vi.fn(), rejectTask: vi.fn(),
}));
vi.mock("@esports/auth", () => ({ useAuthStore: Object.assign(
  (select: (value: unknown) => unknown) => select({ accessToken: "token", user: { id: "7" } }),
  { getState: () => ({ accessToken: "token", user: { id: "7" } }) },
) }));
vi.mock("../order-acceptance", () => ({ acceptTransferTaskWithTeam: acceptTeam }));
vi.mock("@tanstack/react-query", () => ({ useInfiniteQuery: () => ({ ...query, refetch, fetchNextPage: vi.fn() }) }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() }, useFocusEffect: vi.fn() }));
vi.mock("react-native", () => ({ View: "View", StyleSheet: { create: <T,>(value: T) => value } }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("@shopify/flash-list", async () => {
  const { useImperativeHandle } = await import("react");
  return { FlashList: function List({ ref, ...props }: { ref: React.Ref<unknown>; data: unknown[]; renderItem: (args: { item: unknown }) => React.ReactNode }) {
    useImperativeHandle(ref, () => ({ scrollToIndex: scroll }));
    return <div {...props}>{props.data.map((item, index) => <section key={index}>{props.renderItem({ item })}</section>)}</div>;
  } };
});
vi.mock("@/shared/ui/AsyncStates", () => ({ ListFallbackState: "Fallback", LoadingState: "Loading" }));
vi.mock("@/shared/ui/PaginationFooter", () => ({ PaginationFooter: "Footer" }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: toast }));
vi.mock("../hooks/use-order-foreground-refresh", () => ({ useOrderForegroundRefresh: vi.fn() }));
vi.mock("../order-query", () => ({ refreshOrdersForRemoteChange: vi.fn() }));
vi.mock("../order-transfer.api", () => ({ fetchTransferTasks: vi.fn(), respondToTransferTask: rejectTask }));
vi.mock("./OrderCard", () => ({ OrderCard: "Card" }));
const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions[".webp"] = (module) => { module.exports = 1; };
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const task = { transferId: "1", roundId: "2", orderId: "42", taskStatus: "PENDING" };
const target = { transferId: "1" };
let renderer: ReactTestRenderer;
const render = () => <OrderTransferTaskList active target={target} gameIconsByName={new Map()} />;
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  query.data = { pages: [{ items: [task] }] };
  query.isFetching = false;
  scroll.mockResolvedValue(undefined);
  refetch.mockResolvedValue({});
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const load = async () => { await act(async () => renderer.root.findByType("div").props.onLoad()); };
const tick = async (ms = 20) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

it("等待列表实际加载，滚动完成后才确认高亮", async () => {
  let finish!: () => void;
  scroll.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  await act(async () => { renderer = create(render()); });
  await tick();
  expect(scroll).not.toHaveBeenCalled();
  await load();
  await tick();
  expect(scroll).toHaveBeenCalledWith({ index: 0, animated: false });
  expect(renderer.root.findByType("div").props.extraData).toBeUndefined();
  await act(async () => { finish(); });
  expect(renderer.root.findByType("div").props.extraData).toBe("1:2:PENDING");
});

it("本次刷新完成前不使用旧缓存判定目标不存在", async () => {
  let finish!: () => void;
  refetch.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  query.data = { pages: [{ items: [] }] };
  await act(async () => { renderer = create(render()); });
  await load();
  await tick();
  expect(toast).not.toHaveBeenCalled();
  query.data = { pages: [{ items: [task] }] };
  await act(async () => { renderer.update(render()); finish(); });
  await tick();
  expect(scroll).toHaveBeenCalledOnce();
  expect(renderer.root.findByType("div").props.extraData).toBe("1:2:PENDING");
});

it("布局滚动失败后重试，不提前消费定位请求", async () => {
  scroll.mockRejectedValueOnce(new Error("layout not ready"));
  await act(async () => { renderer = create(render()); });
  await load();
  await tick();
  expect(renderer.root.findByType("div").props.extraData).toBeUndefined();
  await tick(200);
  await tick();
  expect(scroll).toHaveBeenCalledTimes(2);
  expect(renderer.root.findByType("div").props.extraData).toBe("1:2:PENDING");
});

it("复用页面再次查看同一订单时，新定位请求仍会执行", async () => {
  await act(async () => { renderer = create(<OrderTransferTaskList active target={{ ...target, requestId: "first" }} gameIconsByName={new Map()} />); });
  await load();
  await tick();
  expect(scroll).toHaveBeenCalledOnce();
  await act(async () => { renderer.update(<OrderTransferTaskList active target={{ ...target, requestId: "second" }} gameIconsByName={new Map()} />); });
  await tick();
  expect(scroll).toHaveBeenCalledTimes(2);
  expect(renderer.root.findByType("div").props.extraData).toBe("1:2:PENDING");
});


it.each([true, false])("转单确认结果 %s 决定是否提示成功和跳转，接单前不导航", async (confirmed) => {
  let finish!: (result: boolean) => void;
  acceptTeam.mockReturnValueOnce(new Promise<boolean>((resolve) => { finish = resolve; }));
  await act(async () => { renderer = create(render()); });
  const card = () => renderer.root.findByType("Card" as ElementType);
  await act(async () => { card().props.onAction(card().props.item, "transferAccept"); });
  expect(acceptTeam).toHaveBeenCalledExactlyOnceWith(task, "token");
  expect(card().props.actionPending).toBe(true);
  expect(router.push).not.toHaveBeenCalled();
  await act(async () => { finish(confirmed); });
  expect(router.push).toHaveBeenCalledTimes(confirmed ? 1 : 0);
  if (confirmed) {
    expect(router.push).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "42", scope: "accept" } });
  } else {
    expect(toast).not.toHaveBeenCalled();
  }
  expect(card().props.actionPending).toBe(false);
  expect(rejectTask).not.toHaveBeenCalled();
});

it("拒绝转单沿用拒单请求，不进入选人", async () => {
  await act(async () => { renderer = create(render()); });
  const card = renderer.root.findByType("Card" as ElementType);
  await act(async () => { card.props.onAction(card.props.item, "transferReject"); });
  expect(rejectTask).toHaveBeenCalledExactlyOnceWith("reject", task, "token");
  expect(acceptTeam).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});
