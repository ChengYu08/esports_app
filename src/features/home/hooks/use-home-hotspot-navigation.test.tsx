import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useHomeHotspotNavigation } from "./use-home-hotspot-navigation";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  authState: {
    accessToken: "token" as string | null,
    user: { id: "user" } as { id: string } | null,
  },
  navigate: vi.fn(),
  preloadMatchIntroVideo: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  showToast: vi.fn(),
  focusEffect: undefined as (() => void) | undefined,
}));

vi.mock("@esports/auth", () => ({
  useAuthStore: (
    selector: (state: typeof mocks.authState) => unknown,
  ) => selector(mocks.authState),
}));

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

vi.mock("expo-router", () => ({
  router: {
    navigate: mocks.navigate,
    push: mocks.push,
    replace: mocks.replace,
  },
  useFocusEffect: (effect: () => void) => {
    mocks.focusEffect = effect;
  },
}));

vi.mock("@/features/match/match-intro-player", () => ({
  preloadMatchIntroVideo: mocks.preloadMatchIntroVideo,
}));

vi.mock("@/shared/ui/app-toast", () => ({
  showToast: mocks.showToast,
}));

let renderer: ReactTestRenderer | undefined;
let navigation: ReturnType<typeof useHomeHotspotNavigation> | undefined;

function Harness() {
  const value = useHomeHotspotNavigation();
  useEffect(() => {
    navigation = value;
  }, [value]);
  return null;
}

function getNavigation() {
  if (!navigation) {
    throw new Error("导航 Hook 尚未初始化");
  }
  return navigation;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authState.accessToken = "token";
  mocks.authState.user = { id: "user" };
  mocks.preloadMatchIntroVideo.mockResolvedValue({});
  mocks.focusEffect = undefined;
  navigation = undefined;
});

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
  }
  renderer = undefined;
});

describe("首页视频热区导航", () => {
  it("建筑与角色入口跳转到对应页面", async () => {
    await act(async () => {
      renderer = create(<Harness />);
    });
    expect(mocks.preloadMatchIntroVideo).toHaveBeenCalledTimes(1);

    await act(async () => {
      await getNavigation().openGameClub();
    });
    expect(getNavigation().houseTransitionVisible).toBe(true);
    expect(mocks.navigate).not.toHaveBeenCalled();
    await act(async () => {
      await getNavigation().finishHouseTransition();
    });
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      pathname: "/(tabs)/discover",
      params: { contentTab: "club", requestId: "1" },
    });

    await act(async () => {
      await getNavigation().openGameGod();
    });
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
    await act(async () => {
      await getNavigation().finishHouseTransition();
    });
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      pathname: "/(tabs)/discover",
      params: { contentTab: "god", requestId: "2" },
    });

    await act(async () => {
      await getNavigation().openRanking();
    });
    expect(mocks.push).not.toHaveBeenCalledWith("/ranking");
    await act(async () => {
      await getNavigation().finishHouseTransition();
    });
    expect(mocks.push).toHaveBeenLastCalledWith("/ranking");

    await act(async () => {
      await getNavigation().openQuickMatch();
    });
    expect(mocks.push).toHaveBeenLastCalledWith("/match");
  });

  it("未登录点击角色时沿用中间入口的登录拦截", async () => {
    mocks.authState.accessToken = null;
    mocks.authState.user = null;
    await act(async () => {
      renderer = create(<Harness />);
    });

    await act(async () => {
      await getNavigation().openQuickMatch();
    });

    expect(mocks.replace).toHaveBeenCalledWith("/login");
    expect(mocks.push).not.toHaveBeenCalledWith("/match");
  });

  it("片头预加载未完成时一键匹配仍立即响应", async () => {
    const preloadTask = new Promise<object>(() => undefined);
    mocks.preloadMatchIntroVideo.mockImplementation(() => preloadTask);

    await act(async () => {
      renderer = create(<Harness />);
    });

    await act(async () => {
      getNavigation().openQuickMatch();
    });

    expect(mocks.push).toHaveBeenCalledWith("/match");
  });

  it("从匹配页返回首页后 IP 热区仍可再次点击", async () => {
    await act(async () => {
      renderer = create(<Harness />);
    });

    await act(async () => {
      getNavigation().openQuickMatch();
      getNavigation().openQuickMatch();
    });
    expect(mocks.push).toHaveBeenCalledTimes(1);

    await act(async () => {
      mocks.focusEffect?.();
    });
    await act(async () => {
      getNavigation().openQuickMatch();
    });

    expect(mocks.push).toHaveBeenCalledTimes(2);
    expect(mocks.push).toHaveBeenNthCalledWith(1, "/match");
    expect(mocks.push).toHaveBeenNthCalledWith(2, "/match");
  });

  it("转场视频预加载未完成时建筑热区仍立即显示转场", async () => {
    const preloadTask = new Promise<object>(() => undefined);
    mocks.preloadMatchIntroVideo.mockImplementation(() => preloadTask);

    await act(async () => {
      renderer = create(<Harness />);
    });

    await act(async () => {
      getNavigation().openGameClub();
    });

    expect(getNavigation().houseTransitionVisible).toBe(true);
  });

  it("盼游电竞房子在转场结束后直接进入游戏俱乐部首页", async () => {
    await act(async () => {
      renderer = create(<Harness />);
    });

    await act(async () => {
      await getNavigation().openPanzhiClub();
    });
    await act(async () => {
      await getNavigation().finishHouseTransition();
    });

    expect(mocks.navigate).toHaveBeenCalledWith({
      pathname: "/(tabs)/discover",
      params: { contentTab: "club", requestId: "1" },
    });
    expect(mocks.push).not.toHaveBeenCalledWith(
      expect.objectContaining({ pathname: "/club/[id]" }),
    );
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(getNavigation().houseTransitionVisible).toBe(false);
  });

  it("iOS 完成一次穿梭导航后返回首页仍可再次点击热区", async () => {
    await act(async () => {
      renderer = create(<Harness />);
    });

    await act(async () => {
      getNavigation().openGameClub();
    });
    await act(async () => {
      await getNavigation().finishHouseTransition();
    });

    await act(async () => {
      getNavigation().openGameGod();
    });

    expect(getNavigation().houseTransitionVisible).toBe(true);
  });
});
