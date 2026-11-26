import { router, useNavigationContainerRef } from "expo-router";
import { useCallback } from "react";
import { normalizeSystemConversationId } from "@/features/message/system-conversations";

type NavigationRef = ReturnType<typeof useNavigationContainerRef>;
type Destination =
  | { pathname: "/chat/[id]"; params: { id: string; title: string } }
  | { pathname: "/order/list"; params: { scope: string; transferId?: string; transferOrderId?: string; transferOrderNo?: string; transferRequestId: string } };

let lockedUntil = 0;
let requestSequence = 0;

type NavigationTree = {
  index?: number;
  type?: string;
  routes: readonly { key?: string; name: string; params?: object; state?: NavigationTree }[];
};

/** Expo Router 的 __root 外层也属于导航状态，必须递归到实际业务栈。 */
function reuseDestination(state: NavigationTree, destination: Destination): NavigationTree | undefined {
  const isStack = state.type !== "tab" && state.type !== "drawer";
  const lastIndex = isStack ? state.index ?? state.routes.length - 1 : state.routes.length - 1;
  // 优先复用最早的页面，兼容清理升级前已经存在的重复链路。
  for (let index = 0; index <= lastIndex; index++) {
    const route = state.routes[index];
    const params = route.params as { id?: string } | undefined;
    const matches = destination.pathname === "/order/list"
      ? route.name === "order/list"
      : route.name === "chat/[id]" && params?.id != null
        && normalizeSystemConversationId(String(params.id)) === normalizeSystemConversationId(destination.params.id);
    const child = !matches && route.state ? reuseDestination(route.state, destination) : undefined;
    if (!matches && !child) {
      continue;
    }
    const routes = isStack ? state.routes.slice(0, index + 1) : [...state.routes];
    routes[index] = matches
      ? { ...route, params: { ...route.params, ...destination.params } }
      : { ...route, state: child };
    return { ...state, index, routes };
  }
  return undefined;
}

/** 按业务身份复用页面，保留目标实例与其下方的返回路径。 */
export function openNotificationRoute(navigation: NavigationRef, destination: Destination) {
  const now = Date.now();
  if (now < lockedUntil) {
    return;
  }
  lockedUntil = now + 600;
  try {
    const state = navigation.getRootState();
    const reused = state ? reuseDestination(state, destination) : undefined;
    if (reused) {
      navigation.resetRoot(reused as Parameters<NavigationRef["resetRoot"]>[0]);
    } else {
      router.push(destination);
    }
  } catch (error) {
    lockedUntil = 0;
    throw error;
  }
}

export function useNotificationNavigation() {
  const navigation = useNavigationContainerRef();
  const openChat = useCallback((id: string, title: string) => {
    openNotificationRoute(navigation, { pathname: "/chat/[id]", params: { id: normalizeSystemConversationId(id), title } });
  }, [navigation]);
  const openTransferTask = useCallback((task: { transferId?: string; orderId?: string; orderNo?: string }) => {
    requestSequence += 1;
    openNotificationRoute(navigation, { pathname: "/order/list", params: {
      scope: "dispatch", transferId: task.transferId, transferOrderId: task.orderId, transferOrderNo: task.orderNo,
      transferRequestId: String(requestSequence),
    } });
  }, [navigation]);
  return { openChat, openTransferTask };
}
