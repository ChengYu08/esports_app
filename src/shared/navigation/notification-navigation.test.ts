import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { openNotificationRoute } from "./notification-navigation";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push }, useNavigationContainerRef: vi.fn() }));
type Navigation = Parameters<typeof openNotificationRoute>[0];
const chat = { pathname: "/chat/[id]", params: { id: "rc_p_50000002", title: "订单助手" } } as const;
const task = (request: string) => ({ pathname: "/order/list" as const, params: { scope: "dispatch", transferId: "42", transferRequestId: request } });
const original = { key: "home", name: "(tabs)" };
let state: { key: string; index: number; routes: { key: string; name: string; params?: object }[] };
const resetRoot = vi.fn((next: typeof state) => { state = next; });
const navigation = { getRootState: () => state, resetRoot } as unknown as Navigation;
let clock = Date.now();
beforeEach(() => {
  vi.useFakeTimers();
  clock += 100000;
  vi.setSystemTime(clock);
  vi.clearAllMocks();
  state = { key: "root", index: 0, routes: [original] };
  push.mockImplementation((href: typeof chat) => {
    state.routes.push({ key: `page-${state.routes.length}`, name: href.pathname.slice(1), params: href.params });
    state.index = state.routes.length - 1;
  });
});
afterEach(() => vi.useRealTimers());
const settle = () => vi.advanceTimersByTime(650);

it("连续循环通知与查看任务，返回栈长度不增长", () => {
  for (let i = 0; i < 10; i++) {
    openNotificationRoute(navigation, chat);
    expect(state.routes).toHaveLength(2);
    expect(state.routes[0]).toEqual(original);
    settle();
    openNotificationRoute(navigation, task(String(i)));
    expect(state.routes).toHaveLength(3);
    settle();
  }
});

it("复用同一会话实例，移除上层转单页并保留会话状态", () => {
  state.routes.push({ key: "assistant", name: "chat/[id]", params: { id: "50000002", title: "旧标题" } }, { key: "tasks", name: "order/list" });
  state.index = 2;
  openNotificationRoute(navigation, chat);
  expect(push).not.toHaveBeenCalled();
  expect(state.routes).toHaveLength(2);
  expect(state.routes[1]).toMatchObject({ key: "assistant", params: chat.params });
});

it("已有其他聊天时新增目标会话，不误退到其他聊天", () => {
  state.routes.push({ key: "friend", name: "chat/[id]", params: { id: "123" } });
  state.index = 1;
  openNotificationRoute(navigation, chat);
  expect(resetRoot).not.toHaveBeenCalled();
  expect(state.routes).toHaveLength(3);
});

it("同页重复点击不叠层，动画窗口内忽略连续导航", () => {
  openNotificationRoute(navigation, chat);
  openNotificationRoute(navigation, chat);
  openNotificationRoute(navigation, task("1"));
  expect(push).toHaveBeenCalledOnce();
  settle();
  openNotificationRoute(navigation, chat);
  expect(state.routes).toHaveLength(2);
});

it("复用订单列表时更新同一订单的新定位请求，保留原页面 key", () => {
  state.routes.push({ key: "tasks", name: "order/list", params: task("old").params }, { key: "assistant", name: "chat/[id]", params: chat.params });
  state.index = 2;
  openNotificationRoute(navigation, task("new"));
  expect(state.routes).toHaveLength(2);
  expect(state.routes[1]).toMatchObject({ key: "tasks", params: { transferRequestId: "new", transferId: "42" } });
});

it("真实 __root 嵌套栈中找到已有页面，不继续 push", () => {
  const business = {
    key: "business", type: "stack", index: 2,
    routes: [original, { key: "assistant", name: "chat/[id]", params: chat.params }, { key: "tasks", name: "order/list" }],
  };
  const root = { key: "container", type: "stack", index: 0, routes: [{ key: "slot", name: "__root", state: business }] };
  const reset = vi.fn();
  const nested = { getRootState: () => root, resetRoot: reset } as unknown as Navigation;
  openNotificationRoute(nested, chat);
  expect(push).not.toHaveBeenCalled();
  const result = reset.mock.calls[0][0];
  expect(result.routes[0].key).toBe("slot");
  expect(result.routes[0].state.routes.map((route: { key: string }) => route.key)).toEqual(["home", "assistant"]);
  expect(result.routes[0].state.index).toBe(1);
});

it("清理已积累的转单与助手交替重复链路，返回只剩最早实例", () => {
  state.routes.push(
    { key: "assistant-first", name: "chat/[id]", params: chat.params },
    { key: "tasks-first", name: "order/list" },
    { key: "assistant-second", name: "chat/[id]", params: chat.params },
    { key: "tasks-second", name: "order/list" },
  );
  state.index = 4;
  openNotificationRoute(navigation, chat);
  expect(state.routes.map((route) => route.key)).toEqual(["home", "assistant-first"]);
});

it("嵌套页复用时保留标签页的其他 tab 和状态", () => {
  const business = {
    key: "business", type: "stack", index: 2,
    routes: [original, { key: "tasks", name: "order/list" }, { key: "assistant", name: "chat/[id]", params: chat.params }],
  };
  const root = { key: "tabs", type: "tab", index: 0, routes: [
    { key: "other", name: "other", params: { retained: true } },
    { key: "main", name: "main", state: business },
  ] };
  const reset = vi.fn();
  openNotificationRoute({ getRootState: () => root, resetRoot: reset } as unknown as Navigation, task("new"));
  const result = reset.mock.calls[0][0];
  expect(result.routes).toHaveLength(2);
  expect(result.routes[0]).toEqual(root.routes[0]);
  expect(result.index).toBe(1);
  expect(result.routes[1].state.routes).toHaveLength(2);
  expect(result.routes[1].state.routes[1].params.transferRequestId).toBe("new");
});

it("真实 __root 包装下循环十次，逐层返回没有交替重复页面", () => {
  type Business = typeof state;
  let root = { key: "container", index: 0, routes: [{ key: "slot", name: "__root", state: { key: "business", index: 0, routes: [original] } as Business }] };
  const nested = {
    getRootState: () => root,
    resetRoot: (next: typeof root) => { root = next; },
  } as unknown as Navigation;
  push.mockImplementation((href: typeof chat) => {
    const business = root.routes[0].state;
    business.routes.push({ key: `page-${business.routes.length}`, name: href.pathname.slice(1), params: href.params });
    business.index = business.routes.length - 1;
  });
  for (let i = 0; i < 10; i++) {
    openNotificationRoute(nested, chat);
    settle();
    openNotificationRoute(nested, task(String(i)));
    settle();
  }
  const business = root.routes[0].state;
  expect(business.routes.map((route) => route.name)).toEqual(["(tabs)", "chat/[id]", "order/list"]);
  business.routes.pop();
  expect(business.routes.at(-1)?.name).toBe("chat/[id]");
  business.routes.pop();
  expect(business.routes.at(-1)?.name).toBe("(tabs)");
});
