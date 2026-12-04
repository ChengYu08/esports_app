import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import CircleFriendsScreen from "./CircleFriendsScreen";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refetch: vi.fn(),
  conversations: [
    { id: "50000000", preview: "平台新通知", time: "10:00", unreadCount: 2 },
    { id: "rc_p_50000002", preview: "订单已支付", time: "09:00", unreadCount: 1 },
  ],
}));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  FlatList: "FlatList",
  RefreshControl: "RefreshControl",
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-status-bar", () => ({ StatusBar: "StatusBar" }));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, navigate: vi.fn() },
  useIsFocused: () => true,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ user: { id: "me" }, accessToken: "test-token" }),
}));
vi.mock("@/features/message/message-store", () => ({
  useMessageStore: (select: (state: unknown) => unknown) =>
    select({ conversations: mocks.conversations }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { skillCards: [] } }),
  useInfiniteQuery: () => ({
    data: { pages: [{ items: [] }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetching: false,
    isRefetching: false,
    refetch: mocks.refetch,
  }),
}));
vi.mock("@/features/mine/api/profile.api", () => ({ fetchProfileGameDetail: vi.fn() }));
vi.mock("./circle.api", () => ({
  fetchFollowedCircles: vi.fn(),
  fetchFollowedExperts: vi.fn(),
}));
vi.mock("./CircleCard", () => ({ CircleCard: "CircleCard" }));
vi.mock("./circle-ui", () => ({ CircleTabs: "CircleTabs", ui: {} }));
vi.mock("@/features/message/screens/MessageScreen", () => ({ default: "MessageScreen" }));
vi.mock("@/features/message/components/MessageOverview", () => ({
  MessageShortcuts: "MessageShortcuts",
}));
vi.mock("@/shared/motion/MotionPressable", () => ({ MotionPressable: "Pressable" }));
vi.mock("@/shared/ui/FadeInImage", () => ({ FadeInImage: "Image" }));
vi.mock("@/shared/ui/PaginationFooter", () => ({ PaginationFooter: "PaginationFooter" }));
vi.mock("@/shared/ui/AsyncStates", () => ({
  EmptyState: "EmptyState",
  ErrorState: "ErrorState",
  LoadingState: "LoadingState",
}));

const assetRequire = createRequire(import.meta.url);
assetRequire.extensions[".svg"] = (module) => { module.exports = 1; };
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
const host = (type: string) => type as unknown as ElementType;
function renderScreen() {
  act(() => { renderer = create(<CircleFriendsScreen />); });
}
function tabs() {
  return renderer!.root.findAllByType(host("CircleTabs"));
}
function sections() {
  return renderer!.root.findAll((node) =>
    ["MessageShortcuts", "CircleTabs", "MessageScreen", "FlatList"].includes(String(node.type)),
  ).map((node) => node.type);
}
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  vi.clearAllMocks();
});

describe("圈友页原型层级", () => {
  it("通知在最上方，其后是好友圈/聊天和关注分类，通知不放进列表滚动区", () => {
    renderScreen();
    expect(sections()).toEqual(["MessageShortcuts", "CircleTabs", "CircleTabs", "FlatList"]);
    expect(tabs()[0].props.items.map((item: { label: string }) => item.label)).toEqual(["好友圈", "聊天"]);
    expect(tabs()[1].props.items.map((item: { label: string }) => item.label)).toEqual(["关注大神", "关注圈子"]);
    expect(tabs()[0].props.value).toBe("friends");
    expect(renderer!.root.findByType(host("FlatList")).props.ListHeaderComponent).toBeUndefined();
  });

  it("切换聊天后仍只有一组顶部通知，内嵌消息页关闭重复通知区", () => {
    renderScreen();
    act(() => tabs()[0].props.onChange("messages"));
    expect(sections()).toEqual(["MessageShortcuts", "CircleTabs", "MessageScreen"]);
    expect(renderer!.root.findByType(host("MessageScreen")).props).toMatchObject({
      embedded: true,
      showShortcuts: false,
    });
  });

  it("关注圈子使用双列，切到聊天再回来仍保留圈子分类", () => {
    renderScreen();
    act(() => tabs()[1].props.onChange("circles"));
    expect(renderer!.root.findByType(host("FlatList")).props.numColumns).toBe(2);
    act(() => tabs()[0].props.onChange("messages"));
    act(() => tabs()[0].props.onChange("friends"));
    expect(tabs()[1].props.value).toBe("circles");
    expect(renderer!.root.findByType(host("FlatList")).props.numColumns).toBe(2);
    expect(renderer!.root.findAllByType(host("MessageShortcuts"))).toHaveLength(1);
  });

  it("顶部通知使用真实摘要和未读数，跳转仍使用规范系统会话ID", () => {
    renderScreen();
    const props = renderer!.root.findByType(host("MessageShortcuts")).props;
    expect(props.shortcuts).toMatchObject([
      { id: "rc_p_50000000", title: "系统通知", preview: "平台新通知", unreadCount: 2 },
      { id: "rc_p_50000002", title: "订单助手", preview: "订单已支付", unreadCount: 1 },
    ]);
    act(() => props.onShortcutPress(props.shortcuts[0]));
    expect(mocks.push).toHaveBeenLastCalledWith({
      pathname: "/chat/[id]",
      params: { id: "rc_p_50000000", title: "平台通知" },
    });
    act(() => props.onShortcutPress(props.shortcuts[1]));
    expect(mocks.push).toHaveBeenLastCalledWith({
      pathname: "/chat/[id]",
      params: { id: "rc_p_50000002", title: "订单助手" },
    });
  });
});
