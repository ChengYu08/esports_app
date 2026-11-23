import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { useIsOffline } from "@/shared/hooks/use-is-offline";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { FlashList, type ListRenderItemInfo } from "@shopify/flash-list";
import type { Club, HomeTab } from "@/features/home/api/home.types";
import { ClubCard } from "@/features/home/components/ClubCard";
import { useHomeClubs } from "@/features/home/hooks/use-home-data";
import { useCallback, useMemo, type ReactNode } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";

type HomeClubsPageProps = {
  /** 本页游戏 id，"" 为「全部」 */
  gameKey: string;
  gameCategoryId: string;
  /** 外层顶部 tab：仅 home 时启用本页查询 */
  topTab: HomeTab;
  focused: boolean;
  bottomInset: number;
  /** 页面头部进入列表滚动区域，与俱乐部卡片一起滚动 */
  listHeader: ReactNode;
  /** 共享的游戏筛选数据正在下拉刷新 */
  sharedRefreshing: boolean;
  onRefreshShared: () => Promise<void>;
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
  listHeader,
  sharedRefreshing,
  onRefreshShared,
}: HomeClubsPageProps) {
  const offline = useIsOffline();
  const clubs = useHomeClubs(
    topTab,
    { gameId: gameKey || undefined, gameCategoryId: gameCategoryId || undefined },
    focused,
  );
  const clubItems = useMemo(
    () => clubs.data?.pages.flatMap((page) => page.items) ?? [],
    [clubs.data],
  );
  const { fetchNextPage, hasNextPage, isFetching } = clubs;
  const loadMoreClubs = useCallback(() => {
    if (!hasNextPage || isFetching) {
      return;
    }
    fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetching]);
  const handleRefresh = async () => {
    await Promise.all([onRefreshShared(), clubs.refetch()]);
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
      ListHeaderComponent={
        <View style={styles.listHeader}>
          {listHeader}
          <View style={styles.listHeaderGap} />
        </View>
      }
      contentContainerStyle={{
        flexGrow: 1,
        backgroundColor: "#F5F6F7",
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
  listHeader: { marginHorizontal: -8 },
  listHeaderGap: { height: 8 },
  clubCell: { paddingHorizontal: 4, paddingBottom: 8 },
});
