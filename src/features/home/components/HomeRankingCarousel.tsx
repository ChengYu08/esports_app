import { rankingApi } from "@/features/ranking/api/ranking.api";
import {
  getRankingProfileParams,
  getRankingParams,
} from "@/features/ranking/api/ranking.contract";
import type {
  RankingBoard,
  RankingItem,
} from "@/features/ranking/api/ranking.types";
import { RankingAvatar } from "@/features/ranking/components/RankingAvatar";
import {
  formatRankingMetric,
  RANKING_BOARDS,
} from "@/features/ranking/ranking.config";
import { useHorizontalSwipePriority } from "@/shared/ui/HorizontalSwipePriority";
import { getDDinProStyle, SYSTEM_FONT } from "@/shared/theme/typography";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FlatList, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

const AUTO_PLAY_INTERVAL_MS = 3_500;

const BOARD_ICONS = {
  GOD: require("../../../../assets/svgs/home-ranking-god.svg"),
  ORDER_RECEIVE: require("../../../../assets/svgs/home-ranking-order.svg"),
  TURNOVER: require("../../../../assets/svgs/home-ranking-turnover.svg"),
};

const RANK_STYLES = [
  { backgroundColor: "#FFF3D4", color: "#D58B16" },
  { backgroundColor: "#F0F1F4", color: "#7D8490" },
  { backgroundColor: "#F8E9DF", color: "#B8734A" },
] as const;

type HomeRankingCarouselProps = {
  active: boolean;
  paused?: boolean;
};

export function HomeRankingCarousel({
  active,
  paused = false,
}: HomeRankingCarouselProps) {
  const [board, setBoard] = useState<RankingBoard>("GOD");
  const [pageWidth, setPageWidth] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const listRef = useRef<FlatList<RankingItem>>(null);
  const swipePriority = useHorizontalSwipePriority();
  const params = useMemo(
    () =>
      getRankingParams({
        boardCode: board,
        rankType: "DAILY",
        gameId: "0",
      }),
    [board],
  );
  const ranking = useQuery({
    queryKey: ["ranking", "top", params],
    queryFn: ({ signal }) => rankingApi.fetchTop(params, signal),
    enabled: active,
  });
  const items = useMemo(() => (ranking.data ?? []).slice(0, 3), [ranking.data]);

  useEffect(() => {
    if (!active || paused || dragging || pageWidth <= 0 || items.length <= 1) {
      return;
    }
    const timer = setTimeout(() => {
      const nextIndex = (pageIndex + 1) % items.length;
      listRef.current?.scrollToOffset({
        offset: pageWidth * nextIndex,
        animated: true,
      });
      setPageIndex(nextIndex);
    }, AUTO_PLAY_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [active, dragging, items.length, pageIndex, pageWidth, paused]);

  const selectBoard = useCallback((nextBoard: RankingBoard) => {
    if (nextBoard === board) {
      return;
    }
    setPageIndex(0);
    setDragging(false);
    setBoard(nextBoard);
  }, [board]);

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (pageWidth <= 0) {
        return;
      }
      const nextIndex = Math.round(
        event.nativeEvent.contentOffset.x / pageWidth,
      );
      setPageIndex(Math.max(0, Math.min(items.length - 1, nextIndex)));
      setDragging(false);
    },
    [items.length, pageWidth],
  );

  const renderItem = useCallback(
    ({ item }: { item: RankingItem }) => (
      <RankingSlide item={item} board={board} width={pageWidth} />
    ),
    [board, pageWidth],
  );

  return (
    <View style={styles.container}>
      <View accessibilityRole="tablist" style={styles.tabs}>
        {RANKING_BOARDS.map((item) => (
          <RankingTab
            key={item.key}
            board={item.key}
            label={item.label}
            selected={item.key === board}
            onSelect={selectBoard}
          />
        ))}
      </View>

      <View
        style={styles.carousel}
        onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}
      >
        {ranking.isPending ? (
          <View style={styles.stateContent}>
            <Text style={styles.stateText}>榜单加载中...</Text>
          </View>
        ) : ranking.isError ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => ranking.refetch()}
            style={styles.stateButton}
          >
            <Text style={styles.stateText}>榜单加载失败，点击重试</Text>
          </Pressable>
        ) : items.length === 0 ? (
          <View style={styles.stateContent}>
            <Text style={styles.stateText}>本期暂无上榜用户</Text>
          </View>
        ) : pageWidth > 0 ? (
          <FlatList
            key={`${board}-${pageWidth}`}
            ref={listRef}
            horizontal
            pagingEnabled
            {...swipePriority}
            data={items}
            keyExtractor={(item) => `${item.rankNo}-${item.userId}`}
            renderItem={renderItem}
            showsHorizontalScrollIndicator={false}
            bounces={false}
            initialNumToRender={3}
            maxToRenderPerBatch={3}
            windowSize={3}
            getItemLayout={(_, index) => ({
              length: pageWidth,
              offset: pageWidth * index,
              index,
            })}
            onScrollBeginDrag={() => setDragging(true)}
            onScrollEndDrag={() => setDragging(false)}
            onMomentumScrollEnd={handleMomentumEnd}
          />
        ) : null}
      </View>

      <View style={styles.dots}>
        {items.map((item, index) => (
          <View
            key={`${item.rankNo}-${item.userId}`}
            style={[styles.dot, index === pageIndex && styles.dotActive]}
          />
        ))}
      </View>
    </View>
  );
}

const RankingTab = memo(function RankingTab({
  board,
  label,
  selected,
  onSelect,
}: {
  board: RankingBoard;
  label: string;
  selected: boolean;
  onSelect: (board: RankingBoard) => void;
}) {
  const icon = BOARD_ICONS[board];
  const handlePress = useCallback(() => {
    onSelect(board);
  }, [board, onSelect]);

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={handlePress}
      style={[styles.tab, selected && styles.tabSelected]}
    >
      <Image source={icon} contentFit="contain" style={styles.tabIcon} />
      <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>
        {label}
      </Text>
    </Pressable>
  );
});

const RankingSlide = memo(function RankingSlide({
  item,
  board,
  width,
}: {
  item: RankingItem;
  board: RankingBoard;
  width: number;
}) {
  const profileParams = getRankingProfileParams(item);
  const openProfile = useCallback(() => {
    if (profileParams) {
      router.push({ pathname: "/profile", params: profileParams });
    }
  }, [profileParams]);
  const metric = formatRankingMetric(item.metricValue, board);
  const rankStyle = RANK_STYLES[item.rankNo - 1] ?? RANK_STYLES[2];
  const unit =
    board === "ORDER_RECEIVE" ? "" : board === "TURNOVER" ? "竹子" : "豪气值";

  return (
    <Pressable
      accessibilityRole={profileParams ? "button" : undefined}
      accessibilityLabel={profileParams ? `查看${item.nickname}的主页` : undefined}
      disabled={!profileParams}
      onPress={openProfile}
      style={[styles.slide, { width }]}
    >
      <View
        style={[styles.rankBadge, { backgroundColor: rankStyle.backgroundColor }]}
      >
        <Text style={[styles.rankNumber, { color: rankStyle.color }]}>NO.{item.rankNo}</Text>
      </View>
      <View style={styles.avatarWrap}>
        <RankingAvatar uri={item.avatar} size={34} />
      </View>
      <Text numberOfLines={1} style={styles.nickname}>
        {item.nickname}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={styles.metric}
      >
        {metric}
        {unit ? <Text style={styles.metricUnit}>{unit}</Text> : null}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 9,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
  },
  tabs: {
    height: 36,
    flexDirection: "row",
    gap: 8,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "transparent",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#F6F6F7",
  },
  tabSelected: {
    borderColor: "#FF99AD",
    backgroundColor: "#FFF1F4",
  },
  tabIcon: {
    width: 19,
    height: 19,
  },
  tabLabel: {
    fontFamily: SYSTEM_FONT,
    color: "#656566",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  tabLabelSelected: {
    color: "#FE1F4C",
    fontWeight: "600",
  },
  carousel: {
    height: 52,
    marginTop: 8,
    borderRadius: 6,
    overflow: "hidden",
    backgroundColor: "#F8F8F9",
  },
  slide: {
    height: 52,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  rankBadge: {
    width: 34,
    height: 20,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  rankNumber: {
    fontSize: 11,
    lineHeight: 14,
    ...getDDinProStyle(600),
  },
  avatarWrap: {
    marginLeft: 8,
    padding: 1,
    borderRadius: 19,
    borderWidth: 0.5,
    borderColor: "#FFB8C6",
  },
  nickname: {
    flex: 1,
    marginLeft: 9,
    marginRight: 8,
    color: "#252529",
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  metric: {
    maxWidth: "38%",
    color: "#FE1F4C",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "right",
    ...getDDinProStyle(600),
  },
  metricUnit: {
    fontFamily: SYSTEM_FONT,
    fontSize: 10,
    fontWeight: "500",
  },
  stateButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stateContent: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stateText: {
    textAlign: "center",
    color: "#99999D",
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  dots: {
    height: 3,
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  dot: {
    width: 4,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#D8D8DC",
  },
  dotActive: {
    width: 12,
    backgroundColor: "#FE4267",
  },
});
