import { useAuthStore } from "@esports/auth";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { fetchClubPage } from "@/features/home/api/home.api";
import type { HomeContentTab } from "@/features/home/home-tabs";
import { preloadMatchIntroVideo } from "@/features/match/match-intro-player";
import { getProtectedNavigationAction } from "@/shared/navigation/tab-access";
import { showToast } from "@/shared/ui/app-toast";

type HouseTransitionDestination =
  | { type: "discover"; contentTab: HomeContentTab }
  | { type: "panzhiClub" }
  | { type: "ranking" };

type FirstClubPage = Awaited<ReturnType<typeof fetchClubPage>>;

export function useHomeHotspotNavigation() {
  const isAuthenticated = useAuthStore((state) =>
    Boolean(state.accessToken && state.user),
  );
  const discoverRequestId = useRef(0);
  const openingQuickMatch = useRef(false);
  const houseTransitionActive = useRef(false);
  const firstClubTask = useRef<Promise<FirstClubPage | null> | null>(null);
  const [houseTransitionDestination, setHouseTransitionDestination] =
    useState<HouseTransitionDestination | null>(null);

  useEffect(() => {
    void preloadMatchIntroVideo().catch(() => undefined);
  }, []);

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
    async (destination: HouseTransitionDestination) => {
      if (houseTransitionActive.current) {
        return;
      }
      houseTransitionActive.current = true;
      await preloadMatchIntroVideo().catch(() => undefined);
      setHouseTransitionDestination(destination);
    },
    [],
  );

  const openGameClub = useCallback(async () => {
    await beginHouseTransition({ type: "discover", contentTab: "club" });
  }, [beginHouseTransition]);

  const openPanzhiClub = useCallback(async () => {
    if (houseTransitionActive.current) {
      return;
    }
    firstClubTask.current = fetchClubPage({}, 1, 1).catch(() => null);
    await beginHouseTransition({ type: "panzhiClub" });
  }, [beginHouseTransition]);

  const openGameGod = useCallback(async () => {
    await beginHouseTransition({ type: "discover", contentTab: "god" });
  }, [beginHouseTransition]);

  const openRanking = useCallback(async () => {
    await beginHouseTransition({ type: "ranking" });
  }, [beginHouseTransition]);

  const finishHouseTransition = useCallback(async () => {
    const destination = houseTransitionDestination;
    if (!destination) {
      return;
    }

    try {
      if (destination.type === "discover") {
        openDiscover(destination.contentTab);
      } else if (destination.type === "ranking") {
        router.push("/ranking");
      } else {
        const page = await (
          firstClubTask.current ?? fetchClubPage({}, 1, 1).catch(() => null)
        );
        if (!page) {
          showToast("俱乐部加载失败，请稍后重试");
          return;
        }
        const club = page.items[0];
        if (!club) {
          showToast("暂无可查看的俱乐部");
          return;
        }
        router.push({ pathname: "/club/[id]", params: { id: club.id } });
      }
    } catch {
      showToast("页面加载失败，请稍后重试");
    } finally {
      firstClubTask.current = null;
      setHouseTransitionDestination(null);
      houseTransitionActive.current = false;
    }
  }, [houseTransitionDestination, openDiscover]);

  const openQuickMatch = useCallback(async () => {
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
      await preloadMatchIntroVideo().catch(() => undefined);
      router.push("/match");
    } finally {
      openingQuickMatch.current = false;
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
