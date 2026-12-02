import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useChannelWindow } from "../channel-window";
import { ChannelWindowHost } from "./ChannelWindowHost";

const mocks = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const pathListeners = new Set<() => void>();
  const route = { pathname: "/", key: "home-1" };
  const navigation = {
    isReady: () => true,
    getCurrentRoute: () => ({ key: route.key }),
    addListener: (_event: string, listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  return { route, navigation, listeners, pathListeners };
});

vi.mock("expo-router", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (listener: () => void) => {
    mocks.pathListeners.add(listener);
    return () => { mocks.pathListeners.delete(listener); };
  };
  return {
    usePathname: () => useSyncExternalStore(subscribe, () => mocks.route.pathname),
    useNavigationContainerRef: () => mocks.navigation,
  };
});
vi.mock("../screens/ChannelLobbyScreen", () => ({ default: "ChannelLobbyScreen" }));
vi.mock("react-native", () => ({
  Animated: {
    Value: class {
      interpolate() { return 0; }
    },
    View: "AnimatedView",
    timing: () => ({ start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }) }),
  },
  Easing: { bezier: () => () => 0 },
  StyleSheet: { absoluteFill: {} },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  View: "View",
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const View = "View" as ElementType;
const Lobby = "ChannelLobbyScreen" as ElementType;
const params = { clubId: "club-1", channelId: "channel-1", roomId: "room-1" };
let renderer: ReactTestRenderer | undefined;

async function open(origin: "bottom" | "icon" = "bottom") {
  await act(async () => { useChannelWindow.getState().open(params, origin); });
}

async function navigate(pathname: string, key: string) {
  await act(async () => {
    Object.assign(mocks.route, { pathname, key });
    mocks.pathListeners.forEach((listener) => listener());
    mocks.listeners.forEach((listener) => listener());
  });
}

async function finishTransition() {
  await act(async () => { vi.advanceTimersByTime(400); });
}

function expectShown() {
  expect(renderer!.root.findByType(Lobby).props.routeDiverged).toBe(false);
  expect(renderer!.root.findByType(View).props.pointerEvents).toBe("auto");
  expect(renderer!.root.findByType(View).props.style[1].display).toBe("flex");
  expect(useChannelWindow.getState().covered).toBe(false);
}

function expectNavigating() {
  expect(renderer!.root.findByType(Lobby).props.routeDiverged).toBe(true);
  expect(renderer!.root.findByType(View).props.pointerEvents).toBe("none");
}

function expectCovered() {
  expectNavigating();
  expect(renderer!.root.findByType(View).props.style[1].display).toBe("none");
  expect(useChannelWindow.getState().covered).toBe(true);
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  Object.assign(mocks.route, { pathname: "/", key: "home-1" });
  useChannelWindow.getState().close();
  await act(async () => { renderer = create(<ChannelWindowHost />); });
  await open();
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  useChannelWindow.getState().close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("频道窗口二级页面让位", () => {
  it("首次充值立即停止大厅交互，转场完成后显示充值页，返回恢复大厅", async () => {
    expectShown();
    await navigate("/star-recharge", "recharge-1");
    expectNavigating();
    expect(useChannelWindow.getState().covered).toBe(false);
    await finishTransition();
    expectCovered();
    await navigate("/", "home-1");
    expectShown();
  });

  it("充值页经浮窗回同一房间后，再次充值仍让位，支持连续多轮", async () => {
    await navigate("/star-recharge", "recharge-1");
    await finishTransition();
    for (let round = 2; round <= 4; round += 1) {
      await open("icon");
      expectShown();
      await navigate("/star-recharge", `recharge-${round}`);
      expectNavigating();
      await finishTransition();
      expectCovered();
    }
  });

  it("同路径页面回退到原锚点时恢复大厅，回到其他同路径实例仍让位", async () => {
    await navigate("/star-recharge", "recharge-2");
    await finishTransition();
    await open("icon");
    await navigate("/star-recharge", "recharge-3");
    await finishTransition();
    expectCovered();
    await navigate("/star-recharge", "recharge-2");
    expectShown();
    await navigate("/star-recharge", "recharge-1");
    await finishTransition();
    expectCovered();
  });

  it("页面实例不变时更新导航状态不隐藏大厅", async () => {
    await navigate("/", "home-1");
    await finishTransition();
    expectShown();
  });

  it("复用页面实例但动态路径变化时仍让位", async () => {
    await navigate("/profile/user-1", "profile-1");
    await finishTransition();
    await open("icon");
    await navigate("/profile/user-2", "profile-1");
    await finishTransition();
    expectCovered();
  });

  it("转场结束前经浮窗恢复时取消旧的隐藏任务", async () => {
    await navigate("/star-recharge", "recharge-1");
    await open("icon");
    await finishTransition();
    expectShown();
  });

  it("最小化后在另一页面恢复时重新登记锚点", async () => {
    await act(async () => { useChannelWindow.getState().minimize(); });
    await navigate("/star-recharge", "recharge-1");
    await open("icon");
    expectShown();
    await navigate("/star-recharge", "recharge-2");
    await finishTransition();
    expectCovered();
  });

  it("卸载时解除导航订阅并取消待执行的隐藏任务", async () => {
    await navigate("/star-recharge", "recharge-1");
    await act(async () => { renderer!.unmount(); });
    renderer = undefined;
    await finishTransition();
    expect(mocks.listeners.size).toBe(0);
    expect(mocks.pathListeners.size).toBe(0);
    expect(useChannelWindow.getState().covered).toBe(false);
  });
});
