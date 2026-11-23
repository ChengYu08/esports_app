import { useAuthStore } from "@esports/auth";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import type { HomeContentTab } from "@/features/home/home-tabs";
import { preloadMatchIntroVideo } from "@/features/match/match-intro-player";
import { getProtectedNavigationAction } from "@/shared/navigation/tab-access";
import { showToast } from "@/shared/ui/app-toast";

type HouseTransitionDestination =
  | { type: "discover"; contentTab: HomeContentTab }
  | { type: "ranking" };

export function useHomeHotspotNavigation() {
  const isAuthenticated = useAuthStore((state) =>
    Boolean(state.accessToken && state.user),
  );
  const discoverRequestId = useRef(0);
  const openingQuickMatch = useRef(false);
  const houseTransitionActive = useRef(false);
  const [houseTransitionDestination, setHouseTransitionDestination] =
    useState<HouseTransitionDestination | null>(null);

  useEffect(() => {
    void preloadMatchIntroVideo().catch(() => undefined);
  }, []);

  useFocusEffect(
    useCallback(() => {
      openingQuickMatch.current = false;
    }, []),
  );

  const openDiscover = useCallback((contentTab: HomeContentTab) => {
    discoverRequestId.current += 1;
    router.navigate({
      pathname: "/(tabs)/discover",
      params: {
        contentTab,
        requestId: String(discoverRequestId.current),
      },
    });
  }, []);

  const beginHouseTransition = useCallback(
    (destination: HouseTransitionDestination) => {
      if (houseTransitionActive.current) {
        return;
      }
      houseTransitionActive.current = true;
      setHouseTransitionDestination(destination);
      // 预加载只是体验优化，不能阻塞热区点击反馈。
      preloadMatchIntroVideo().catch(() => undefined);
    },
    [],
  );

  const openGameClub = useCallback(() => {
    beginHouseTransition({ type: "discover", contentTab: "club" });
  }, [beginHouseTransition]);

  const openPanzhiClub = useCallback(() => {
    beginHouseTransition({ type: "discover", contentTab: "club" });
  }, [beginHouseTransition]);

  const openGameGod = useCallback(() => {
    beginHouseTransition({ type: "discover", contentTab: "god" });
  }, [beginHouseTransition]);

  const openRanking = useCallback(() => {
    beginHouseTransition({ type: "ranking" });
  }, [beginHouseTransition]);

  const navigateToHouseDestination = useCallback(async (
    destination: HouseTransitionDestination,
  ) => {
    try {
      if (destination.type === "discover") {
        openDiscover(destination.contentTab);
      } else {
        router.push("/ranking");
      }
    } catch {
      showToast("页面加载失败，请稍后重试");
    } finally {
      houseTransitionActive.current = false;
    }
  }, [openDiscover]);

  const finishHouseTransition = useCallback(async () => {
    const destination = houseTransitionDestination;
    if (!destination) {
      return;
    }

    try {
      await navigateToHouseDestination(destination);
    } finally {
      setHouseTransitionDestination(null);
    }
  }, [houseTransitionDestination, navigateToHouseDestination]);

  const openQuickMatch = useCallback(() => {
    const action = getProtectedNavigationAction("match", isAuthenticated);
    if (action.type === "login") {
      router.replace("/login");
      return;
    }
    if (openingQuickMatch.current) {
      return;
    }

    openingQuickMatch.current = true;
    try {
      // 匹配页自身会处理片头加载，入口不能被原生预加载 Promise 卡住。
      preloadMatchIntroVideo().catch(() => undefined);
      router.push("/match");
    } catch (error) {
      openingQuickMatch.current = false;
      throw error;
    }
  }, [isAuthenticated]);

  return {
    openGameClub,
    openPanzhiClub,
    openGameGod,
    openRanking,
    openQuickMatch,
    houseTransitionVisible: houseTransitionDestination !== null,
    finishHouseTransition,
  };
}
