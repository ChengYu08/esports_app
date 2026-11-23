import Animated, { useEvent, useSharedValue } from "react-native-reanimated";
import { createHorizontalSwipeLock } from "@/shared/ui/horizontal-swipe-lock";
import { createPagerSelection } from "@/shared/ui/pager-selection";
import {
  HOME_TABS,
  type HomeContentTab,
} from "@/features/home/home-tabs";
import { HorizontalSwipePriorityContext } from "@/shared/ui/HorizontalSwipePriority";
import PagerView from "react-native-pager-view";
import { CircleScreen } from "@/features/circle/screens/CircleScreen";
import GodListScreen from "@/features/god/screens/GodListScreen";
import type { GameKey, HomeTab } from "@/features/home/api/home.types";
import { HomeClubsPage } from "@/features/home/components/HomeClubsPage";
import { HomeHeader, HomeTopBar } from "@/features/home/components/HomeHeader";
import { HomePopupModal } from "@/features/home/components/HomePopupModal";
import {
  useHomeGames,
  useHomePopup,
  useHomeTopBanner,
} from "@/features/home/hooks/use-home-data";
import {
  hasHomePopupShownThisSession,
  isHomePopupEnabled,
  markHomePopupShownThisSession,
} from "@/features/home/home-popup-session";
import {
  markStartupDialogActive,
  markStartupDialogDone,
  useStartupDialogGate,
} from "@/features/startup-dialog/startup-dialog-gate";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

type HomeScreenProps = {
  initialContentTab?: HomeContentTab;
};

export default function HomeScreen({
  initialContentTab = "club",
}: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [topTab, setTopTab] = useState<HomeTab>("home");
  const pagerProgress = useSharedValue(0);
  const onPageScroll = useEvent<{ eventName: string; position: number; offset: number }>((event) => {
    "worklet";
    if (event.eventName.endsWith("onPageScroll")) {
      pagerProgress.value = event.position + event.offset;
    }
  }, ["onPageScroll"]);
  const pagerRef = useRef<PagerView>(null);
  const pagerIndexRef = useRef(0);
  const [pagerSelection] = useState(createPagerSelection);
  const setPagerEnabled = useCallback((enabled: boolean) => {
    pagerRef.current?.setScrollEnabled(enabled);
  }, []);
  const [swipeLock] = useState(createHorizontalSwipeLock);
  const setSwipeLocked = useCallback((owner: symbol, acquire: boolean) => {
    const changed = acquire ? swipeLock.acquire(owner) : swipeLock.release(owner);
    if (changed) {
      setPagerEnabled(!acquire);
    }
  }, [setPagerEnabled, swipeLock]);
  // 首页 pane 内的游戏 pager：横滑俱乐部列表跟手切换游戏筛选。
  const gamesPagerRef = useRef<PagerView>(null);
  const gamesPagerIndexRef = useRef(0);
  const [gamesPagerSelection] = useState(createPagerSelection);
  const [gamesSwipeLock] = useState(createHorizontalSwipeLock);
  const setGamesPagerScrollEnabled = useCallback((enabled: boolean) => {
    gamesPagerRef.current?.setScrollEnabled(enabled);
  }, []);
  const setGamesPagerLocked = useCallback((owner: symbol, acquire: boolean) => {
    const changed = acquire
      ? gamesSwipeLock.acquire(owner)
      : gamesSwipeLock.release(owner);
    if (changed) {
      setGamesPagerScrollEnabled(!acquire);
    }
  }, [gamesSwipeLock, setGamesPagerScrollEnabled]);
  // Banner 和两层筛选的横滑同时锁住游戏 pager 与顶部频道 pager。
  const setHomePagersLocked = useCallback((owner: symbol, acquire: boolean) => {
    setSwipeLocked(owner, acquire);
    setGamesPagerLocked(owner, acquire);
  }, [setSwipeLocked, setGamesPagerLocked]);
  const [refreshingHome, setRefreshingHome] = useState(false);
  // 已访问频道保留状态，相邻频道提前挂载以支持跟手滑动。
  const [mountedTabs, setMountedTabs] = useState<Record<HomeTab, boolean>>({
    home: true,
    circle: false,
  });
  useEffect(() => {
    const index = HOME_TABS.findIndex((item) => item.key === topTab);
    if (index >= 0 && pagerIndexRef.current !== index) {
      pagerIndexRef.current = index;
      pagerSelection.request(index);
      pagerRef.current?.setPage(index);
    }
  }, [pagerSelection, topTab]);
  const currentTabIndex = HOME_TABS.findIndex((item) => item.key === topTab);
  const shouldMountTab = (tab: HomeTab) =>
    mountedTabs[tab] || Math.abs(HOME_TABS.findIndex((item) => item.key === tab) - currentTabIndex) <= 1;
  const [homeContentTab, setHomeContentTab] =
    useState<HomeContentTab>(initialContentTab);
  const [godContentMounted, setGodContentMounted] = useState(
    initialContentTab === "god",
  );
  const [game, setGame] = useState<GameKey>("");
  // 已访问游戏保留挂载状态，相邻游戏提前挂载以支持跟手滑动。
  const [mountedGames, setMountedGames] = useState<Record<string, boolean>>({});
  const games = useHomeGames(
    topTab === "home" && homeContentTab === "club" && focused,
  );
  const topBanner = useHomeTopBanner(topTab === "home" && focused);
  const { refetch: refetchGames } = games;
  const selectedGame =
    (games.data ?? []).some((item) => String(item.id) === game)
      ? game
      : "";
  const homePopupEnabled = isHomePopupEnabled(Platform.OS);
  const homePopupQuery = useHomePopup(
    homePopupEnabled && topTab === "home" && focused,
  );
  const [homePopupDismissed, setHomePopupDismissed] = useState(false);
  const canPresentHomePopup = useStartupDialogGate((state) =>
    state.canPresent("homePopup"),
  );
  const homePopup = homePopupQuery.data ?? null;
  const homePopupVisible = Boolean(
    homePopupEnabled &&
      topTab === "home" &&
      focused &&
      !homePopupDismissed &&
      !hasHomePopupShownThisSession() &&
      homePopup &&
      homePopup.items.length > 0 &&
      canPresentHomePopup,
  );

  useEffect(() => {
    if (!homePopupEnabled) {
      markStartupDialogDone("homePopup");
      return;
    }
    if (!homePopupVisible) {
      return;
    }
    markStartupDialogActive("homePopup");
  }, [homePopupEnabled, homePopupVisible]);

  const dismissHomePopup = useCallback(() => {
    markHomePopupShownThisSession();
    setHomePopupDismissed(true);
    markStartupDialogDone("homePopup");
  }, []);

  const selectTopTab = useCallback((tab: HomeTab) => {
    setTopTab(tab);
    setMountedTabs((current) =>
      current[tab] ? current : { ...current, [tab]: true },
    );
  }, []);
  const selectHomeContentTab = useCallback((tab: HomeContentTab) => {
    setHomeContentTab(tab);
    if (tab === "god") {
      setGodContentMounted(true);
    }
  }, []);
  const gamePagerItems = useMemo(
    () => [
      { key: "" },
      ...(games.data ?? []).map((item) => ({ key: String(item.id) })),
    ],
    [games.data],
  );
  const activeGameIndex = gamePagerItems.findIndex(
    (item) => item.key === selectedGame,
  );
  const selectGame = useCallback((nextGameKey: string) => {
    setMountedGames((current) =>
      current[nextGameKey]
        ? current
        : { ...current, [nextGameKey]: true },
    );
    setGame(nextGameKey);
  }, []);
  const shouldMountGame = useCallback(
    (gameKey: string) => {
      const index = gamePagerItems.findIndex((item) => item.key === gameKey);
      return (
        Boolean(mountedGames[gameKey]) ||
        (index >= 0 && Math.abs(index - activeGameIndex) <= 1)
      );
    },
    [activeGameIndex, gamePagerItems, mountedGames],
  );
  useEffect(() => {
    if (
      activeGameIndex < 0 ||
      gamesPagerIndexRef.current === activeGameIndex
    ) {
      return;
    }
    gamesPagerIndexRef.current = activeGameIndex;
    gamesPagerSelection.request(activeGameIndex);
    gamesPagerRef.current?.setPage(activeGameIndex);
  }, [activeGameIndex, gamesPagerSelection]);
  const onGamesPageSelected = useCallback(
    (event: { nativeEvent: { position: number } }) => {
      const index = event.nativeEvent.position;
      if (!gamesPagerSelection.select(index)) {
        return;
      }
      gamesPagerIndexRef.current = index;
      const item = gamePagerItems[index];
      if (item) {
        selectGame(item.key);
      }
    },
    [gamePagerItems, gamesPagerSelection, selectGame],
  );
  const retryFilters = useCallback(async () => {
    await refetchGames();
  }, [refetchGames]);
  // 下拉刷新顶部 Banner 和游戏筛选，俱乐部列表由页面自己刷新。
  const refreshShared = useCallback(async () => {
    setRefreshingHome(true);
    try {
      await Promise.all([games.refetch(), topBanner.refetch()]);
    } finally {
      setRefreshingHome(false);
    }
  }, [games, topBanner]);

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top },
      ]}
    >
      <HomeTopBar
        tab={topTab}
        contentTab={homeContentTab}
        onTabChange={selectTopTab}
        progress={pagerProgress}
      />
      <HorizontalSwipePriorityContext.Provider value={setSwipeLocked}>
        <AnimatedPagerView
          ref={pagerRef}
          style={styles.paneContainer}
          initialPage={0}
          onPageScroll={onPageScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>}
          onPageScrollStateChanged={(event) => {
            if (event.nativeEvent.pageScrollState === "dragging") {
              pagerSelection.beginDrag();
            }
          }}
          onPageSelected={(event) => {
            const index = event.nativeEvent.position;
            if (!pagerSelection.select(index)) {
              return;
            }
            pagerIndexRef.current = index;
            const item = HOME_TABS[index];
            if (item) {
              selectTopTab(item.key);
            }
          }}
        >
          {HOME_TABS.map(({ key }) => (
            <View key={key} style={styles.pane} collapsable={false}>
              {key === "home" && shouldMountTab("home") && (
                <View style={styles.homePane}>
                  <View
                    style={[
                      styles.contentPane,
                      homeContentTab !== "club" && styles.hiddenPane,
                    ]}
                  >
                    <HorizontalSwipePriorityContext.Provider value={setHomePagersLocked}>
                      <AnimatedPagerView
                        ref={gamesPagerRef}
                        style={styles.gamesPager}
                        initialPage={0}
                        onPageScrollStateChanged={(event) => {
                          if (event.nativeEvent.pageScrollState === "dragging") {
                            gamesPagerSelection.beginDrag();
                          }
                        }}
                        onPageSelected={onGamesPageSelected}
                      >
                        {gamePagerItems.map((item) => (
                          <View
                            key={item.key || "all"}
                            style={styles.gamesPane}
                            collapsable={false}
                          >
                            {shouldMountGame(item.key) ? (
                              <HomeClubsPage
                                gameKey={item.key}
                                gameCategoryId=""
                                topTab={topTab}
                                focused={focused && homeContentTab === "club"}
                                bottomInset={insets.bottom}
                                listHeader={
                                  <HomeHeader
                                    contentTab={homeContentTab}
                                    onContentTabChange={selectHomeContentTab}
                                    game={selectedGame}
                                    games={games.data ?? []}
                                    filterError={games.isError}
                                    onRetryFilters={retryFilters}
                                    bannerSlot={topBanner.data ?? null}
                                    bannerPaused={
                                      !focused ||
                                      topTab !== "home" ||
                                      item.key !== selectedGame
                                    }
                                    onGameChange={selectGame}
                                  />
                                }
                                sharedRefreshing={
                                  refreshingHome ||
                                  games.isRefetching ||
                                  topBanner.isRefetching
                                }
                                onRefreshShared={refreshShared}
                              />
                            ) : null}
                          </View>
                        ))}
                      </AnimatedPagerView>
                    </HorizontalSwipePriorityContext.Provider>
                  </View>
                  {godContentMounted ? (
                    <View
                      style={[
                        styles.godPane,
                        homeContentTab !== "god" && styles.hiddenPane,
                      ]}
                    >
                      <GodListScreen
                        active={
                          focused &&
                          topTab === "home" &&
                          homeContentTab === "god"
                        }
                        listHeader={
                          <HomeHeader
                            contentTab={homeContentTab}
                            onContentTabChange={selectHomeContentTab}
                            game={selectedGame}
                            games={games.data ?? []}
                            filterError={games.isError}
                            onRetryFilters={retryFilters}
                            bannerSlot={topBanner.data ?? null}
                            bannerPaused={
                              !focused ||
                              topTab !== "home" ||
                              homeContentTab !== "god"
                            }
                            onGameChange={selectGame}
                          />
                        }
                        sharedRefreshing={
                          refreshingHome ||
                          games.isRefetching ||
                          topBanner.isRefetching
                        }
                        onRefreshShared={refreshShared}
                      />
                    </View>
                  ) : null}
                </View>
              )}
              {key === "circle" && shouldMountTab("circle") && (
                <CircleScreen
                  active={focused && topTab === "circle"}
                  bottomInset={insets.bottom}
                  embedded
                />
              )}
            </View>
          ))}
        </AnimatedPagerView>
      </HorizontalSwipePriorityContext.Provider>
      {homePopupEnabled && homePopup ? (
        <HomePopupModal
          visible={homePopupVisible}
          items={homePopup.items}
          intervalMs={homePopup.intervalMs}
          onDismiss={dismissHomePopup}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: "100%", backgroundColor: "#F5F6F7" },
  // 首页游戏 pager 铺满，每个页面的头部进入对应列表并随页面滚动。
  homePane: { flex: 1 },
  contentPane: { flex: 1 },
  godPane: { flex: 1 },
  hiddenPane: { display: "none" },
  gamesPager: { flex: 1 },
  gamesPane: { flex: 1 },
  paneContainer: { flex: 1 },
  pane: { flex: 1 },
  emptyCourt: {
    minHeight: 500,
    alignItems: "center",
    justifyContent: "center",
  },
});
