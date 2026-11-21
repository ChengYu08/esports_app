import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { useIsOffline } from "@/shared/hooks/use-is-offline";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { FlashList, type ListRenderItemInfo } from "@shopify/flash-list";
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
import { RefreshControl, StyleSheet, View } from "react-native";

type HomeClubsPageProps = {
  /** 本页游戏 id，"" 为「全部」 */
  gameKey: string;
  gameCategoryId: string;
  /** 外层顶部 tab：仅 home 时启用本页查询 */
  topTab: HomeTab;
  focused: boolean;
  bottomInset: number;
  /** 共享头部高度：列表内容向下让出头部区域 */
  headerHeight: number;
  /** 共享的 Banner 和筛选数据正在下拉刷新 */
  sharedRefreshing: boolean;
  onRefreshShared: () => void;
  /** 列表滚动开始/结束：父级据此暂停头部轮播 */
  onScrollActive: () => void;
  onScrollSettled: () => void;
};

const renderClub = ({ item }: ListRenderItemInfo<Club>) => (
  <View style={styles.clubCell}>
    <ClubCard club={item} />
  </View>
);

/** 首页单个游戏的俱乐部列表，支持独立分页查询与滚动位置。 */
export function HomeClubsPage({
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
}: HomeClubsPageProps) {
  const offline = useIsOffline();
  const clubs = useHomeClubs(
    topTab,
    { gameId: gameKey || undefined, gameCategoryId: gameCategoryId || undefined },
    focused,
  );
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
    <FlashList
      style={styles.clubList}
      data={clubItems}
      keyExtractor={(item) => item.id}
      renderItem={renderClub}
      masonry
      numColumns={2}
      optimizeItemArrangement={false}
      contentContainerStyle={{
        flexGrow: 1,
        backgroundColor: "#F5F6F7",
        paddingTop: headerHeight + 8,
        paddingBottom: 100 + bottomInset,
        paddingHorizontal: 8,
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
  clubCell: { paddingHorizontal: 4, paddingBottom: 8 },
});
