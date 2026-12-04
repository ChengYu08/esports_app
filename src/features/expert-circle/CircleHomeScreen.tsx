import { fetchGodPage, GOD_EMPTY_FILTERS } from "@/features/god/api/god.api";
import { HomeTopBanner } from "@/features/home/components/HomeBannerSections";
import {
  useHomeGames,
  useHomeTopBanner,
} from "@/features/home/hooks/use-home-data";
import { rankingApi } from "@/features/ranking/api/ranking.api";
import type { RankingPeriod } from "@/features/ranking/api/ranking.types";
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { MotionFocus } from "@/shared/motion/MotionFocus";
import { MotionListItem } from "@/shared/motion/MotionListItem";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CircleActions,
  CircleGameFilter,
  CircleHeader,
  CircleTabs,
  ui,
} from "./circle-ui";
import { ExpertCard } from "./ExpertCard";
import { ExpertRankingRow } from "./ExpertRankingRow";
import { getExpertKey, mergeExpertPages } from "./expert-list";

const CONTENT_TABS = [
  { key: "experts", label: "圈内大神" },
  { key: "ranking", label: "大神排行" },
] as const;
const BOARDS = [
  { key: "ORDER_RECEIVE", label: "大神接单榜" },
  { key: "TURNOVER", label: "大神流水榜" },
] as const;
const PERIODS = [
  { key: "DAILY", label: "日榜" },
  { key: "WEEKLY", label: "周榜" },
] as const;

export default function CircleHomeScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [content, setContent] = useState<"experts" | "ranking">("experts");
  const [gameId, setGameId] = useState("");
  const [board, setBoard] = useState<"ORDER_RECEIVE" | "TURNOVER">(
    "ORDER_RECEIVE",
  );
  const [period, setPeriod] = useState<RankingPeriod>("DAILY");
  const games = useHomeGames(focused);
  const banner = useHomeTopBanner(focused);
  const gods = useInfiniteQuery({
    queryKey: ["god-list", gameId ? Number(gameId) : null, GOD_EMPTY_FILTERS],
    queryFn: ({ pageParam, signal }) =>
      fetchGodPage({
        gameId: gameId ? Number(gameId) : null,
        filters: GOD_EMPTY_FILTERS,
        page: pageParam,
        pageSize: 10,
        signal,
      }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      pages.reduce((total, page) => total + page.items.length, 0) < last.total
        ? pages.length + 1
        : undefined,
    enabled: focused && content === "experts",
  });
  const experts = useMemo(
    () => mergeExpertPages(gods.data?.pages),
    [gods.data?.pages],
  );
  const rankings = useQuery({
    queryKey: ["circle-ranking", board, period, gameId],
    queryFn: ({ signal }) =>
      rankingApi.fetchTop(
        { boardCode: board, rankType: period, gameId: gameId || "0" },
        signal,
      ),
    enabled: focused && content === "ranking",
    staleTime: 30_000,
  });
  const header = (
    <View style={ui.listHeader}>
      <HomeTopBanner slot={banner.data ?? null} paused={!focused} />
      <CircleActions active={focused} />
      <CircleTabs items={CONTENT_TABS} value={content} onChange={setContent} />
      {content === "ranking" ? (
        <View style={ui.rankingFilters}>
          <CircleTabs
            compact
            items={BOARDS}
            value={board}
            onChange={setBoard}
          />
          <CircleTabs
            compact
            items={PERIODS}
            value={period}
            onChange={setPeriod}
          />
        </View>
      ) : null}
      <CircleGameFilter
        tintedTabs
        games={games.data ?? []}
        value={gameId}
        onChange={setGameId}
      />
    </View>
  );
  const refreshShared = () => Promise.all([games.refetch(), banner.refetch()]);
  return (
    <View style={[ui.screen, { paddingTop: insets.top }]}>
      {focused ? <StatusBar style="dark" /> : null}
      <CircleHeader title="发现圈子" backgroundColor={ui.screen.backgroundColor} emphasized />
      <MotionFocus active={focused} transitionKey={`${content}:${gameId}:${board}:${period}`} style={ui.content}>
      {content === "experts" ? (
        <FlatList
          key="experts"
          numColumns={2}
          data={experts}
          keyExtractor={getExpertKey}
          renderItem={({ item, index }) => (
            <MotionListItem index={index} style={ui.listCell}>
              <ExpertCard item={item} />
            </MotionListItem>
          )}
          ListHeaderComponent={header}
          contentContainerStyle={[
            ui.listContent,
            { paddingBottom: 100 + insets.bottom },
          ]}
          refreshControl={
            <RefreshControl
              tintColor="#FF315A"
              refreshing={
                focused && gods.isRefetching && !gods.isFetchingNextPage
              }
              onRefresh={() => Promise.all([refreshShared(), gods.refetch()])}
            />
          }
          onEndReached={() => {
            if (gods.hasNextPage && !gods.isFetching) {
              gods.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            gods.isPending ? (
              <LoadingState />
            ) : (
              <ListFallbackState
                kind={gods.isError ? "loadFailed" : "empty"}
                message={
                  gods.isError
                    ? "大神加载失败，请重试"
                    : "这个游戏暂时还没有大神"
                }
                onRetry={gods.refetch}
              />
            )
          }
          ListFooterComponent={
            gods.data?.pages[0]?.items.length ? (
              <PaginationFooter
                loading={gods.isFetchingNextPage}
                hasMore={gods.hasNextPage}
                failed={gods.isFetchNextPageError}
                onRetry={gods.fetchNextPage}
              />
            ) : null
          }
          initialNumToRender={8}
          windowSize={5}
        />
      ) : (
        <FlatList
          key="ranking"
          data={rankings.data ?? []}
          keyExtractor={(item) => `${item.userId}-${item.rankNo}`}
          renderItem={({ item, index }) => (
            <MotionListItem index={index}>
              <ExpertRankingRow item={item} board={board} active={focused} />
            </MotionListItem>
          )}
          ListHeaderComponent={header}
          contentContainerStyle={[
            ui.listContent,
            { paddingBottom: 100 + insets.bottom },
          ]}
          refreshControl={
            <RefreshControl
              tintColor="#FF315A"
              refreshing={focused && rankings.isRefetching}
              onRefresh={() =>
                Promise.all([refreshShared(), rankings.refetch()])
              }
            />
          }
          ListEmptyComponent={
            rankings.isPending ? (
              <LoadingState />
            ) : (
              <ListFallbackState
                kind={rankings.isError ? "loadFailed" : "empty"}
                message={
                  rankings.isError ? "榜单加载失败，请重试" : "本期榜单暂未产生"
                }
                onRetry={rankings.refetch}
              />
            )
          }
          initialNumToRender={8}
          windowSize={5}
        />
      )}
      </MotionFocus>
    </View>
  );
}
