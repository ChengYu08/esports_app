import Animated, { useEvent, useSharedValue } from "react-native-reanimated";
import { createHorizontalSwipeLock } from "@/shared/ui/horizontal-swipe-lock";
import { createPagerSelection } from "@/features/home/home-pager-state";
import { HOME_TABS } from "@/features/home/home-tabs";
import { HorizontalSwipePriorityContext } from "@/shared/ui/HorizontalSwipePriority";
import PagerView from "react-native-pager-view";
import { CourtHomeScreen } from "@/features/court/screens/CourtHomeScreen";
import GodListScreen from "@/features/god/screens/GodListScreen";
import RankingScreen from "@/features/ranking/screens/RankingScreen";
import { RankingBackground } from "@/features/ranking/components/RankingBackground";
import type { GameKey, HomeTab } from "@/features/home/api/home.types";
import { ClubCard } from "@/features/home/components/ClubCard";
import {
  beginClubListScroll,
  CLUB_LIST_SCROLL_SETTLE_MS,
  initialClubListScrollState,
  markClubListEndReached,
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
  useHomeClubs,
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
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { useIsOffline } from "@/shared/hooks/use-is-offline";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { showToast, toastDurations } from "@/shared/ui/app-toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

// 排行榜 tab 渐变在安全区之下的高度：顶部导航 44 + 榜单切换 56 + 标题 88，与 RankingScreen 内嵌布局对齐。
const RANKING_GRADIENT_BODY = 188;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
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
  const clubs = useHomeClubs(
    topTab,
    {
      gameId: selectedGame || undefined,
      gameCategoryId: selectedCategory || undefined,
    },
    focused,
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

  // 用拖拽/惯性的起止事件跟踪列表滚动，不在逐帧 onScroll 里做 JS 状态更新。
  const scrollStateRef = useRef(initialClubListScrollState);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const clubsRef = useRef(clubs);
  useEffect(() => {
    clubsRef.current = clubs;
  });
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
  const flushPendingEndReached = useCallback(() => {
    const { pendingEndReached } = scrollStateRef.current;
    scrollStateRef.current = settleClubListScroll(scrollStateRef.current);
    setCarouselPaused(false);
    const current = clubsRef.current;
    if (pendingEndReached && current.hasNextPage && !current.isFetching) {
      current.fetchNextPage();
    }
  }, []);
  const scheduleListScrollSettle = useCallback(() => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
    }
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      flushPendingEndReached();
    }, CLUB_LIST_SCROLL_SETTLE_MS);
  }, [flushPendingEndReached]);
  // 切走频道/失焦会中断惯性滚动事件流，滚动标志可能永远停在 true（轮播暂停、分页挂起失效），事件侧兜底复位。
  const resetListScrollState = useCallback(() => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    if (scrollStateRef.current.scrolling || scrollStateRef.current.pendingEndReached) {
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

  const clubItems = useMemo(
    () => clubs.data?.pages.flatMap((page) => page.items) ?? [],
    [clubs.data],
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
  }, []);
  const openWeeklyRanking = useCallback(() => {
    setRankingInitialFilters({ boardCode: "ORDER_RECEIVE", rankType: "WEEKLY", gameId: "0" });
    // 推荐卡每次进入均定位周榜，普通顶部频道切换继续保留原有筛选状态。
    setRankingEntry((value) => value + 1);
    selectTopTab("ranking");
  }, [selectTopTab]);
  const retryFilters = useCallback(async () => {
    await Promise.all([refetchGames(), refetchCategories()]);
  }, [refetchGames, refetchCategories]);
  const refreshHome = async () => {
    setRefreshingHome(true);
    try {
      await Promise.all([
        clubs.refetch(),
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
  };
  const loadMoreClubs = () => {
    if (!clubs.hasNextPage || clubs.isFetching) {
      return;
    }
    // 惯性滚动中触底先挂起，滚动稳定后补发，避免分页数据落地时整页重渲染与滚动抢主线程。
    if (scrollStateRef.current.scrolling) {
      scrollStateRef.current = markClubListEndReached(scrollStateRef.current);
      return;
    }
    clubs.fetchNextPage();
  };
  const renderClub = useCallback(
    ({ item }: { item: (typeof clubItems)[number] }) => (
      <ClubCard club={item} />
    ),
    [],
  );
  const header = useMemo(
    () => (
      <View style={styles.homeHeader}>
        <HomeHeader
          tab={topTab}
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
          onGameChange={setGame}
          carouselPaused={carouselPaused}
        />
      </View>
    ),
    [
      topTab,
      selectedGame,
      categoryGames,
      categories.data,
      selectedCategory,
      selectCategory,
      games.isError,
      categories.isError,
      retryFilters,
      bannerSlots,
      selectTopTab,
      carouselPaused,
      highlights,
      openWeeklyRanking,
    ],
  );
  const isHomeLoading = games.isLoading || categories.isLoading;

  // 列表兜底态：首屏失败或断网未加载出走失败/无网络态，否则走空态
  const clubsFallbackKind =
    clubs.isError || (offline && clubs.data === undefined)
      ? offline
        ? "offline"
        : "loadFailed"
      : "empty";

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
                    <FlatList
                      style={styles.clubList}
                      data={clubItems}
                      keyExtractor={(item) => item.id}
                      renderItem={renderClub}
                      ListHeaderComponent={header}
                      contentContainerStyle={{
                        flexGrow: 1,
                        backgroundColor: "#fff",
                        paddingBottom: 100 + insets.bottom,
                      }}
                      refreshControl={
                        <RefreshControl
                          refreshing={
                            refreshingHome ||
                            (clubs.isRefetching && !clubs.isFetchingNextPage) ||
                            games.isRefetching ||
                            categories.isRefetching ||
                            banners.isRefetching ||
                            highlights.ranking.isRefetching ||
                            highlights.clubs.isRefetching
                          }
                          onRefresh={refreshHome}
                          tintColor="#FE1F4C"
                        />
                      }
                      onEndReached={loadMoreClubs}
                      onEndReachedThreshold={0.3}
                      windowSize={7}
                      maxToRenderPerBatch={6}
                      updateCellsBatchingPeriod={50}
                      initialNumToRender={8}
                      onScrollBeginDrag={markListScrollActive}
                      onScrollEndDrag={scheduleListScrollSettle}
                      onMomentumScrollBegin={markListScrollActive}
                      onMomentumScrollEnd={scheduleListScrollSettle}
                      ListEmptyComponent={
                        clubs.isLoading ? (
                          <LoadingState />
                        ) : (
                          <ListFallbackState
                            kind={clubsFallbackKind}
                            message={clubsFallbackKind === "empty" ? "暂无俱乐部" : undefined}
                            onRetry={clubs.refetch}
                          />
                        )
                      }
                      ListFooterComponent={
                        clubItems.length > 0 ? (
                          <PaginationFooter
                            loading={clubs.isFetchingNextPage}
                            hasMore={clubs.hasNextPage}
                            pageCount={clubs.data?.pages.length}
                            failed={clubs.isFetchNextPageError}
                            onRetry={clubs.fetchNextPage}
                          />
                        ) : null
                      }
                    />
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
  homeHeader: { backgroundColor: "#F5F6F7" },
  clubList: { backgroundColor: "#F5F6F7" },
  paneContainer: { flex: 1 },
  pane: { flex: 1 },
  emptyCourt: {
    minHeight: 500,
    alignItems: "center",
    justifyContent: "center",
  },
});
