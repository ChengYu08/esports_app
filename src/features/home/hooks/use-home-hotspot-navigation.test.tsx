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
  fetchClubPage: vi.fn(),
  navigate: vi.fn(),
  preloadMatchIntroVideo: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock("@esports/auth", () => ({
  useAuthStore: (
    selector: (state: typeof mocks.authState) => unknown,
  ) => selector(mocks.authState),
}));

vi.mock("expo-router", () => ({
  router: {
    navigate: mocks.navigate,
    push: mocks.push,
    replace: mocks.replace,
  },
}));

vi.mock("@/features/home/api/home.api", () => ({
  fetchClubPage: mocks.fetchClubPage,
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
    mocks.fetchClubPage.mockResolvedValue({
      items: [{ id: "first-club" }],
      hasMore: false,
      nextPage: 2,
    });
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
      await getNavigation().openPanzhiClub();
    });
    expect(mocks.push).not.toHaveBeenCalledWith({
      pathname: "/club/[id]",
      params: { id: "first-club" },
    });
    await act(async () => {
      await getNavigation().finishHouseTransition();
    });
    expect(mocks.push).toHaveBeenLastCalledWith({
      pathname: "/club/[id]",
      params: { id: "first-club" },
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

  it("片头预加载完成后才进入一键匹配页", async () => {
    let finishPreload: ((value: object) => void) | undefined;
    const preloadTask = new Promise<object>((resolve) => {
      finishPreload = resolve;
    });
    mocks.preloadMatchIntroVideo.mockImplementation(() => preloadTask);

    await act(async () => {
      renderer = create(<Harness />);
    });

    const navigationTask = getNavigation().openQuickMatch();
    expect(mocks.push).not.toHaveBeenCalledWith("/match");

    await act(async () => {
      finishPreload?.({});
      await navigationTask;
    });
    expect(mocks.push).toHaveBeenCalledWith("/match");
  });

  it("俱乐部请求失败时在转场结束后提示且不跳转", async () => {
    mocks.fetchClubPage.mockRejectedValue(new Error("network"));
    await act(async () => {
      renderer = create(<Harness />);
    });

    await act(async () => {
      await getNavigation().openPanzhiClub();
    });
    await act(async () => {
      await getNavigation().finishHouseTransition();
    });

    expect(mocks.showToast).toHaveBeenCalledWith("俱乐部加载失败，请稍后重试");
    expect(mocks.push).not.toHaveBeenCalledWith(
      expect.objectContaining({ pathname: "/club/[id]" }),
    );
    expect(getNavigation().houseTransitionVisible).toBe(false);
  });
});
