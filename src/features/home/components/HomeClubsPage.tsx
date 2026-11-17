import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { useIsOffline } from "@/shared/hooks/use-is-offline";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import type { Club, HomeTab } from "@/features/home/api/home.types";
import { ClubCard } from "@/features/home/components/ClubCard";
import { useHomeClubs } from "@/features/home/hooks/use-home-data";
import {
  beginClubListScroll,
  CLUB_LIST_SCROLL_SETTLE_MS,
  initialClubListScrollState,
  markClubListEndReached,
  settleClubListScroll,
} from "@/features/home/club-list-scroll";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { RefreshControl, StyleSheet } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

type HomeClubsPageProps = {
  /** 在游戏 pager 里的页序（用于向共享头部注册滚动偏移） */
  pageIndex: number;
  /** 本页游戏 id，"" 为「全部」 */
  gameKey: string;
  gameCategoryId: string;
  /** 外层顶部 tab：仅 home 时启用本页查询 */
  topTab: HomeTab;
  focused: boolean;
  bottomInset: number;
  /** 共享头部高度：列表内容向下让出头部区域 */
  headerHeight: number;
  /** 共享数据（banner/品类/游戏/精选）下拉刷新中 */
  sharedRefreshing: boolean;
  onRefreshShared: () => void;
  /** 列表滚动开始/结束：父级据此暂停头部轮播 */
  onScrollActive: () => void;
  onScrollSettled: () => void;
  /** 向父级注册本页滚动偏移，供头部塌陷位移在横滑时按页插值 */
  registerScrollValue: (pageIndex: number, scrollY: SharedValue<number>) => void;
};

const renderClub = ({ item }: { item: Club }) => <ClubCard club={item} />;

/** 首页单个游戏的俱乐部列表页：games pager 里一页一个游戏，各自独立分页查询与滚动位置 */
export function HomeClubsPage({
  pageIndex,
  gameKey,
  gameCategoryId,
  topTab,
  focused,
  bottomInset,
  headerHeight,
  sharedRefreshing,
  onRefreshShared,
  onScrollActive,
  onScrollSettled,
  registerScrollValue,
}: HomeClubsPageProps) {
  const offline = useIsOffline();
  const clubs = useHomeClubs(
    topTab,
    { gameId: gameKey || undefined, gameCategoryId: gameCategoryId || undefined },
    focused,
  );
  // 本页滚动偏移共享值：注册给父级，头部塌陷位移据此跟随本页滚动
  const scrollY = useSharedValue(0);
  // 先声明滚动写入（React Compiler 禁止在 effect 之后修改 effect 依赖过的值）
  const handleScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  useEffect(() => {
    registerScrollValue(pageIndex, scrollY);
  }, [pageIndex, registerScrollValue, scrollY]);
  // 用拖拽/惯性的起止事件跟踪本页滚动，滚动期间触底先挂起分页，稳定后补发
  const scrollStateRef = useRef(initialClubListScrollState);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clubsRef = useRef(clubs);
  useEffect(() => {
    clubsRef.current = clubs;
  });
  const markScrollActive = useCallback(() => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    const wasScrolling = scrollStateRef.current.scrolling;
    scrollStateRef.current = beginClubListScroll(scrollStateRef.current);
    if (!wasScrolling) {
      onScrollActive();
    }
  }, [onScrollActive]);
  const flushPendingEndReached = useCallback(() => {
    const { pendingEndReached } = scrollStateRef.current;
    scrollStateRef.current = settleClubListScroll(scrollStateRef.current);
    onScrollSettled();
    const current = clubsRef.current;
    if (pendingEndReached && current.hasNextPage && !current.isFetching) {
      current.fetchNextPage();
    }
  }, [onScrollSettled]);
  const scheduleScrollSettle = useCallback(() => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
    }
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      flushPendingEndReached();
    }, CLUB_LIST_SCROLL_SETTLE_MS);
  }, [flushPendingEndReached]);
  // 失焦会中断惯性滚动事件流，滚动标志可能停在 true（轮播暂停、分页挂起失效），事件侧兜底复位
  useEffect(() => {
    if (focused) {
      return;
    }
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    if (scrollStateRef.current.scrolling || scrollStateRef.current.pendingEndReached) {
      scrollStateRef.current = initialClubListScrollState;
      onScrollSettled();
    }
  }, [focused, onScrollSettled]);
  useEffect(() => {
    return () => {
      if (settleTimer.current !== null) {
        clearTimeout(settleTimer.current);
      }
    };
  }, []);
  const clubItems = useMemo(
    () => clubs.data?.pages.flatMap((page) => page.items) ?? [],
    [clubs.data],
  );
  const loadMoreClubs = () => {
    if (!clubs.hasNextPage || clubs.isFetching) {
      return;
    }
    if (scrollStateRef.current.scrolling) {
      scrollStateRef.current = markClubListEndReached(scrollStateRef.current);
      return;
    }
    clubs.fetchNextPage();
  };
  const handleRefresh = () => {
    onRefreshShared();
    clubs.refetch();
  };
  // 列表兜底态：首屏失败或断网未加载出走失败/无网络态，否则走空态
  const fallbackKind =
    clubs.isError || (offline && clubs.data === undefined)
      ? offline
        ? "offline"
        : "loadFailed"
      : "empty";
  return (
    <Animated.FlatList
      style={styles.clubList}
      data={clubItems}
      keyExtractor={(item) => item.id}
      renderItem={renderClub}
      onScroll={handleScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{
        flexGrow: 1,
        backgroundColor: "#fff",
        paddingTop: headerHeight,
        paddingBottom: 100 + bottomInset,
      }}
      refreshControl={
        <RefreshControl
          refreshing={
            sharedRefreshing || (clubs.isRefetching && !clubs.isFetchingNextPage)
          }
          onRefresh={handleRefresh}
          tintColor="#FE1F4C"
        />
      }
      onEndReached={loadMoreClubs}
      onEndReachedThreshold={0.3}
      windowSize={7}
      maxToRenderPerBatch={6}
      updateCellsBatchingPeriod={50}
      initialNumToRender={8}
      onScrollBeginDrag={markScrollActive}
      onScrollEndDrag={scheduleScrollSettle}
      onMomentumScrollBegin={markScrollActive}
      onMomentumScrollEnd={scheduleScrollSettle}
      ListEmptyComponent={
        clubs.isLoading ? (
          <LoadingState />
        ) : (
          <ListFallbackState
            kind={fallbackKind}
            message={fallbackKind === "empty" ? "暂无俱乐部" : undefined}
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
  );
}

const styles = StyleSheet.create({
  clubList: { flex: 1, backgroundColor: "#F5F6F7" },
});
