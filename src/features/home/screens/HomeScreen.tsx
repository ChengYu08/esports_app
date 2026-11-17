import Animated, { useAnimatedStyle, useEvent, useSharedValue, type SharedValue } from "react-native-reanimated";
import { createHorizontalSwipeLock } from "@/shared/ui/horizontal-swipe-lock";
import { createPagerSelection } from "@/shared/ui/pager-selection";
import { HOME_TABS } from "@/features/home/home-tabs";
import { HorizontalSwipePriorityContext } from "@/shared/ui/HorizontalSwipePriority";
import PagerView from "react-native-pager-view";
import { CourtHomeScreen } from "@/features/court/screens/CourtHomeScreen";
import GodListScreen from "@/features/god/screens/GodListScreen";
import RankingScreen from "@/features/ranking/screens/RankingScreen";
import { RankingBackground } from "@/features/ranking/components/RankingBackground";
import type { GameKey, HomeTab } from "@/features/home/api/home.types";
import { HomeClubsPage } from "@/features/home/components/HomeClubsPage";
import {
  beginClubListScroll,
  CLUB_LIST_SCROLL_SETTLE_MS,
  initialClubListScrollState,
  settleClubListScroll,
} from "@/features/home/club-list-scroll";
import { HomeHeader, HomeTopBar } from "@/features/home/components/HomeHeader";
import { HomeSkeleton } from "@/features/home/components/HomeSkeleton";
import { HomeHighlights } from "@/features/home/components/HomeHighlights";
import { useHomeHighlights } from "@/features/home/hooks/use-home-highlights";
import { DEFAULT_RANKING_FILTERS } from "@/features/ranking/ranking.config";
import type { RankingFilters } from "@/features/ranking/api/ranking.types";
import { HomePopupModal } from "@/features/home/components/HomePopupModal";
import {
  useHomeBanners,
  useHomeGameCategories,
  useHomeGames,
  useHomePopup,
} from "@/features/home/hooks/use-home-data";
import {
  hasHomePopupShownThisSession,
  markHomePopupShownThisSession,
} from "@/features/home/home-popup-session";
import {
  markStartupDialogActive,
  markStartupDialogDone,
  useStartupDialogGate,
} from "@/features/startup-dialog/startup-dialog-gate";
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { showToast, toastDurations } from "@/shared/ui/app-toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

// 排行榜 tab 渐变在安全区之下的高度：顶部导航 44 + 榜单切换 56 + 标题 88，与 RankingScreen 内嵌布局对齐。
const RANKING_GRADIENT_BODY = 188;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { reviewerApplied, ticketSubmitted } = useLocalSearchParams<{
    reviewerApplied?: string;
    ticketSubmitted?: string;
  }>();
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
  // 首页 pane 内的游戏 pager：横滑俱乐部列表跟手切换游戏筛选
  const gamesPagerRef = useRef<PagerView>(null);
  const gamesPagerIndexRef = useRef(0);
  const [gamesPagerSelection] = useState(createPagerSelection);
  const gamesPagerProgress = useSharedValue(0);
  const onGamesPageScroll = useEvent<{ eventName: string; position: number; offset: number }>((event) => {
    "worklet";
    if (event.eventName.endsWith("onPageScroll")) {
      gamesPagerProgress.value = event.position + event.offset;
    }
  }, ["onPageScroll"]);
  const [gamesSwipeLock] = useState(createHorizontalSwipeLock);
  const setGamesPagerScrollEnabled = useCallback((enabled: boolean) => {
    gamesPagerRef.current?.setScrollEnabled(enabled);
  }, []);
  const setGamesPagerLocked = useCallback((owner: symbol, acquire: boolean) => {
    const changed = acquire ? gamesSwipeLock.acquire(owner) : gamesSwipeLock.release(owner);
    if (changed) {
      setGamesPagerScrollEnabled(!acquire);
    }
  }, [gamesSwipeLock, setGamesPagerScrollEnabled]);
  // 首页 pane 内的横滑内容（banner/品类行/游戏 chips）同时锁内外两个 pager，
  // 避免滑筛选栏到边缘时误切游戏页或顶部 tab
  const setHomePagersLocked = useCallback((owner: symbol, acquire: boolean) => {
    setSwipeLocked(owner, acquire);
    setGamesPagerLocked(owner, acquire);
  }, [setSwipeLocked, setGamesPagerLocked]);
  const [rankingEntry, setRankingEntry] = useState(0);
  const [refreshingHome, setRefreshingHome] = useState(false);
  const [rankingInitialFilters, setRankingInitialFilters] = useState<RankingFilters>(DEFAULT_RANKING_FILTERS);
  const highlights = useHomeHighlights(topTab === "home" && focused);
  // 已访问频道保留状态，相邻频道提前挂载以支持跟手滑动。
  const [mountedTabs, setMountedTabs] = useState<Record<HomeTab, boolean>>({
    home: true,
    god: false,
    ranking: false,
    court: false,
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
  const [courtEntry, setCourtEntry] = useState(0);
  const [courtInitialPage, setCourtInitialPage] = useState<"court" | "ticket">(
    "court",
  );
  const [game, setGame] = useState<GameKey>("");
  const [category, setCategory] = useState("");
  // 已访问游戏保留挂载状态（列表滚动位置/分页不丢），相邻游戏提前挂载以支持跟手滑动
  const [mountedGames, setMountedGames] = useState<Record<string, boolean>>({});
  const games = useHomeGames(topTab === "home" && focused);
  const categories = useHomeGameCategories(topTab === "home" && focused);
  const { refetch: refetchGames } = games;
  const { refetch: refetchCategories } = categories;
  const selectedCategory = categories.data?.some((item) => item.id === category)
    ? category
    : "";
  const categoryGames = useMemo(
    () =>
      (games.data ?? []).filter(
        (item) => !selectedCategory || item.gameCategoryId === selectedCategory,
      ),
    [games.data, selectedCategory],
  );
  // 后台移除已选品类时，同时清除该品类下的游戏筛选。
  const isCategoryAvailable = !category || selectedCategory !== "";
  const selectedGame =
    isCategoryAvailable &&
    categoryGames.some((item) => String(item.id) === game)
      ? game
      : "";
  const banners = useHomeBanners(topTab, focused);
  const homePopupQuery = useHomePopup(topTab === "home" && focused);
  const [homePopupVisible, setHomePopupVisible] = useState(false);
  const canPresentHomePopup = useStartupDialogGate((state) =>
    state.canPresent("homePopup"),
  );
  const bannerSlots = useMemo(() => banners.data ?? [], [banners.data]);
  const homePopup = homePopupQuery.data ?? null;

  useEffect(() => {
    if (topTab !== "home" || !focused) {
      return;
    }
    if (hasHomePopupShownThisSession()) {
      return;
    }
    if (!homePopup || homePopup.items.length === 0) {
      return;
    }
    if (!canPresentHomePopup) {
      return;
    }
    markStartupDialogActive("homePopup");
    setHomePopupVisible(true);
  }, [canPresentHomePopup, focused, homePopup, topTab]);

  const dismissHomePopup = useCallback(() => {
    markHomePopupShownThisSession();
    setHomePopupVisible(false);
    markStartupDialogDone("homePopup");
  }, []);

  // 用拖拽/惯性的起止事件跟踪任一游戏页列表滚动，滚动期间暂停头部轮播；
  // 触底分页挂起由各游戏页内部处理，这里只负责共享的轮播暂停。
  const scrollStateRef = useRef(initialClubListScrollState);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const markListScrollActive = useCallback(() => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    const wasScrolling = scrollStateRef.current.scrolling;
    scrollStateRef.current = beginClubListScroll(scrollStateRef.current);
    if (!wasScrolling) {
      setCarouselPaused(true);
    }
  }, []);
  const scheduleListScrollSettle = useCallback(() => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
    }
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      scrollStateRef.current = settleClubListScroll(scrollStateRef.current);
      setCarouselPaused(false);
    }, CLUB_LIST_SCROLL_SETTLE_MS);
  }, []);
  // 切走频道/失焦会中断惯性滚动事件流，滚动标志可能永远停在 true（轮播暂停失效），事件侧兜底复位。
  const resetListScrollState = useCallback(() => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    if (scrollStateRef.current.scrolling) {
      scrollStateRef.current = initialClubListScrollState;
      setCarouselPaused(false);
    }
  }, []);
  useEffect(() => {
    return () => {
      if (settleTimer.current !== null) {
        clearTimeout(settleTimer.current);
      }
    };
  }, []);
  // 失焦（跳俱乐部详情等）时惯性事件流被切断，回来前先复位滚动标志。
  useFocusEffect(
    useCallback(() => {
      return () => {
        resetListScrollState();
      };
    }, [resetListScrollState]),
  );
  // 共享头部（banner/精选/品类/游戏筛选行）塌陷位移：取当前游戏页滚动量（夹在头部总高内），
  // 横滑游戏时按 pager 进度在相邻两页滚动量间插值，两页内容从同一份头部下方滑过。
  // 各页滚动偏移用 state 数组保存（React Compiler 会冻结 ref 内容，禁止原地扩容）
  const [gamesScrollValues, setGamesScrollValues] = useState<SharedValue<number>[]>([]);
  const registerGamesScrollValue = useCallback((pageIndex: number, scrollY: SharedValue<number>) => {
    setGamesScrollValues((current) => {
      if (current[pageIndex] === scrollY) {
        return current;
      }
      const next = current.slice();
      next[pageIndex] = scrollY;
      return next;
    });
  }, []);
  const [homeHeaderHeight, setHomeHeaderHeight] = useState(0);
  const handleHomeHeaderLayout = useCallback((event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setHomeHeaderHeight((prev) => (Math.abs(height - prev) > 1 ? height : prev));
  }, []);
  const homeHeaderTranslateStyle = useAnimatedStyle(() => {
    if (homeHeaderHeight <= 0) {
      return { transform: [{ translateY: 0 }] };
    }
    const progress = gamesPagerProgress.value;
    const index = Math.floor(progress);
    const fraction = progress - index;
    const clampOffset = (value: number) =>
      Math.min(Math.max(value, 0), homeHeaderHeight);
    const valueA = gamesScrollValues[index];
    const valueB = gamesScrollValues[index + 1];
    const offsetA = valueA ? clampOffset(valueA.value) : 0;
    const offsetB = valueB ? clampOffset(valueB.value) : offsetA;
    const offset = offsetA + (offsetB - offsetA) * fraction;
    return { transform: [{ translateY: -offset }] };
  }, [gamesPagerProgress, gamesScrollValues, homeHeaderHeight]);

  useFocusEffect(
    useCallback(() => {
      if (reviewerApplied !== "1" && ticketSubmitted !== "1") {
        return;
      }
      const timer = setTimeout(() => {
        setTopTab("court");
        setCourtInitialPage(ticketSubmitted === "1" ? "ticket" : "court");
        // 流程完成后打开对应的新加载列表。
        setCourtEntry((entry) => entry + 1);
        router.setParams({
          reviewerApplied: undefined,
          ticketSubmitted: undefined,
        });
        showToast(
          ticketSubmitted === "1"
            ? "提交成功"
            : "申请成功，请等待平台通知审核结果",
          {
            duration: toastDurations.LONG,
          },
        );
      }, 0);
      return () => clearTimeout(timer);
    }, [reviewerApplied, ticketSubmitted]),
  );

  const selectTopTab = useCallback((tab: HomeTab) => {
    resetListScrollState();
    setTopTab(tab);
    setMountedTabs((current) =>
      current[tab] ? current : { ...current, [tab]: true },
    );
  }, [resetListScrollState]);
  const selectCategory = useCallback((id: string) => {
    setCategory(id);
    setGame("");
    // 品类切换后游戏列表整体重建：清空游戏页挂载记录与滚动偏移注册，pager 按 key 重建回到「全部」页
    setMountedGames({});
    setGamesScrollValues([]);
    gamesPagerIndexRef.current = 0;
  }, []);
  // 游戏 pager 页（「全部」+ 各游戏），与游戏筛选行一一对应
  const gamePagerItems = useMemo(
    () => [{ key: "" }, ...categoryGames.map((item) => ({ key: String(item.id) }))],
    [categoryGames],
  );
  const activeGameIndex = gamePagerItems.findIndex((item) => item.key === selectedGame);
  const selectGame = useCallback((nextGameKey: string) => {
    setMountedGames((current) =>
      current[nextGameKey] ? current : { ...current, [nextGameKey]: true },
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
    [gamePagerItems, mountedGames, activeGameIndex],
  );
  // 点击游戏筛选行 → pager 跟随切页（request 屏蔽切页过程中的原生回写）
  useEffect(() => {
    if (activeGameIndex < 0 || gamesPagerIndexRef.current === activeGameIndex) {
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
    [gamesPagerSelection, gamePagerItems, selectGame],
  );
  const openWeeklyRanking = useCallback(() => {
    setRankingInitialFilters({ boardCode: "ORDER_RECEIVE", rankType: "WEEKLY", gameId: "0" });
    // 推荐卡每次进入均定位周榜，普通顶部频道切换继续保留原有筛选状态。
    setRankingEntry((value) => value + 1);
    selectTopTab("ranking");
  }, [selectTopTab]);
  const retryFilters = useCallback(async () => {
    await Promise.all([refetchGames(), refetchCategories()]);
  }, [refetchGames, refetchCategories]);
  // 下拉刷新只刷新共享数据（banner/品类/游戏/精选）；各游戏页的俱乐部列表由页面自己刷新
  const refreshShared = useCallback(async () => {
    setRefreshingHome(true);
    try {
      await Promise.all([
        games.refetch(),
        categories.refetch(),
        banners.refetch(),
        highlights.broadcasts.refetch(),
        highlights.ranking.refetch(),
        highlights.clubs.refetch(),
      ]);
    } finally {
      setRefreshingHome(false);
    }
  }, [banners, categories, games, highlights]);
  const isHomeLoading = games.isLoading || categories.isLoading;

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top },
      ]}
    >
      {topTab === "ranking" ? (
        // 设计稿渐变从屏幕顶端开始，覆盖安全区、顶部 tab、榜单切换和标题，止于白色榜单面板顶部。
        <RankingBackground height={insets.top + RANKING_GRADIENT_BODY} />
      ) : null}
      <HomeTopBar tab={topTab} onTabChange={selectTopTab} progress={pagerProgress} />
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
                <>
                  {isHomeLoading ? (
                    <HomeSkeleton bottomPadding={100 + insets.bottom} />
                  ) : (
                    <View style={styles.homePane}>
                      <HorizontalSwipePriorityContext.Provider value={setHomePagersLocked}>
                        <AnimatedPagerView
                          ref={gamesPagerRef}
                          key={selectedCategory}
                          style={styles.gamesPager}
                          initialPage={0}
                          onPageScroll={onGamesPageScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>}
                          onPageScrollStateChanged={(event) => {
                            if (event.nativeEvent.pageScrollState === "dragging") {
                              gamesPagerSelection.beginDrag();
                            }
                          }}
                          onPageSelected={onGamesPageSelected}
                        >
                          {gamePagerItems.map((item, index) => (
                            <View key={item.key || "all"} style={styles.gamesPane} collapsable={false}>
                              {shouldMountGame(item.key) ? (
                                <HomeClubsPage
                                  pageIndex={index}
                                  gameKey={item.key}
                                  gameCategoryId={selectedCategory}
                                  topTab={topTab}
                                  focused={focused}
                                  bottomInset={insets.bottom}
                                  headerHeight={homeHeaderHeight}
                                  sharedRefreshing={
                                    refreshingHome ||
                                    games.isRefetching ||
                                    categories.isRefetching ||
                                    banners.isRefetching ||
                                    highlights.ranking.isRefetching ||
                                    highlights.clubs.isRefetching
                                  }
                                  onRefreshShared={refreshShared}
                                  onScrollActive={markListScrollActive}
                                  onScrollSettled={scheduleListScrollSettle}
                                  registerScrollValue={registerGamesScrollValue}
                                />
                              ) : null}
                            </View>
                          ))}
                        </AnimatedPagerView>
                      </HorizontalSwipePriorityContext.Provider>
                      {/* 共享头部：横滑游戏列表时保持不动（跟随当前页滚动塌陷），列表从其下方滑过 */}
                      <Animated.View
                        style={[styles.homeHeader, homeHeaderTranslateStyle]}
                        onLayout={handleHomeHeaderLayout}
                        pointerEvents="box-none"
                      >
                        <HomeHeader
                          tab="home"
                          game={selectedGame}
                          games={categoryGames}
                          categories={categories.data ?? []}
                          category={selectedCategory}
                          onCategoryChange={selectCategory}
                          filterError={games.isError || categories.isError}
                          onRetryFilters={retryFilters}
                          bannerSlots={bannerSlots}
                          highlights={<HomeHighlights state={highlights} paused={carouselPaused} onOpenRanking={openWeeklyRanking} />}
                          onTabChange={selectTopTab}
                          onGameChange={selectGame}
                          carouselPaused={carouselPaused}
                        />
                      </Animated.View>
                    </View>
                  )}
                </>
              )}
              {key === "god" && shouldMountTab("god") && <GodListScreen active={topTab === "god"} />}
              {key === "ranking" && shouldMountTab("ranking") && (
                <RankingScreen key={rankingEntry} embedded active={topTab === "ranking"} initialFilters={rankingInitialFilters} />
              )}
              {key === "court" && shouldMountTab("court") && (
                <CourtHomeScreen key={courtEntry} active={topTab === "court"} bottomInset={insets.bottom} initialPage={courtInitialPage} />
              )}
            </View>
          ))}
        </AnimatedPagerView>
      </HorizontalSwipePriorityContext.Provider>
      {homePopup ? (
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
  // 首页 pane：游戏 pager 铺满，共享头部悬浮其上
  homePane: { flex: 1 },
  gamesPager: { flex: 1 },
  gamesPane: { flex: 1 },
  homeHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "#F5F6F7",
  },
  paneContainer: { flex: 1 },
  pane: { flex: 1 },
  emptyCourt: {
    minHeight: 500,
    alignItems: "center",
    justifyContent: "center",
  },
});
