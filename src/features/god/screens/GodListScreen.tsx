import { useHorizontalSwipePriority } from "@/shared/ui/HorizontalSwipePriority";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useIsFocused } from "expo-router";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  ReduceMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    fetchGodPage,
    GOD_EMPTY_FILTERS,
    type GodFilters,
    type GodListItem,
} from "@/features/god/api/god.api";
import { GodListCard } from "@/features/god/components/GodListCard";
import { fetchGames } from "@/features/home/api/home.api";
import { useVoicePlayer } from "@/shared/audio/use-voice-player";
import { useIsOffline } from "@/shared/hooks/use-is-offline";
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { CachedImage } from "@/shared/ui/CachedImage";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { motionDuration, motionEasing } from "@/shared/motion/tokens";

const allGamesIcon = require("../../../../assets/svgs/god-all-games.svg");
const arrowDownIcon = require("../../../../assets/svgs/arrow-fill-down.svg");
const arrowUpDownIcon = require("../../../../assets/svgs/arrow-fill-up-down.svg");

const PAGE_SIZE = 10;

type FilterKey = keyof GodFilters;

const FILTER_DEFS: {
  key: FilterKey;
  label: string;
  /** sort 为价格排序的双向箭头，其余为下拉箭头 */
  arrow: "down" | "sort";
  options: { value: string; label: string }[];
}[] = [
  {
    key: "gender",
    label: "性别",
    arrow: "down",
    options: [
      { value: "", label: "不限" },
      { value: "male", label: "男" },
      { value: "female", label: "女" },
    ],
  },
  {
    key: "status",
    label: "状态",
    arrow: "down",
    options: [
      { value: "", label: "不限" },
      { value: "online", label: "空闲中" },
      { value: "busy", label: "游戏中" },
    ],
  },
  {
    key: "price",
    label: "价格",
    arrow: "sort",
    options: [
      { value: "", label: "不限" },
      { value: "asc", label: "从低到高" },
      { value: "desc", label: "从高到低" },
    ],
  },
];

const ALL_GAME_KEY = "all";

type GamePillItem = {
  id: string;
  label: string;
  iconUrl: string | null;
};

/** 筛选行高度与其底部的弹层/蒙层起点 */
const FILTER_BAR_HEIGHT = 34;
const FILTER_OVERLAY_ENTER = FadeIn.duration(motionDuration.overlayEnter)
  .easing(motionEasing.out)
  .reduceMotion(ReduceMotion.System);
const FILTER_MENU_ENTER = FadeInDown.duration(motionDuration.contentEnter)
  .easing(motionEasing.out)
  .withInitialValues({ opacity: 0, transform: [{ translateY: -8 }] })
  .reduceMotion(ReduceMotion.System);
const FILTER_MENU_EXIT = FadeOut.duration(motionDuration.overlayExit)
  .easing(motionEasing.out)
  .reduceMotion(ReduceMotion.System);

function FilterMenu({
  options,
  value,
  top,
  onSelect,
  onClose,
}: {
  options: { value: string; label: string }[];
  value: string;
  top: number;
  onSelect: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <>
      <Animated.View
        entering={FILTER_OVERLAY_ENTER}
        exiting={FILTER_MENU_EXIT}
        style={[styles.menuOverlay, { top }]}
      >
        <Pressable
          accessibilityLabel="关闭筛选"
          feedback="none"
          onPress={onClose}
          style={styles.menuOverlayPress}
        />
      </Animated.View>
      <Animated.View
        entering={FILTER_MENU_ENTER}
        exiting={FILTER_MENU_EXIT}
        style={[styles.menuPanel, { top }]}
      >
        <View style={styles.menuOptions}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onSelect(option.value)}
                style={[
                  styles.menuOption,
                  selected && styles.menuOptionSelected,
                ]}
              >
                <Text
                  style={[
                    styles.menuOptionText,
                    selected && styles.menuOptionTextSelected,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
    </>
  );
}

/** 标签兜底配色：后台未下发移动端背景色时使用（对齐设计稿 Tag/大神 组件色板 node 1126-176457） */
function levelTagColor(tagName: string) {
  // 注意顺序：魔王pro 要先于 魔王 判断
  if (tagName.includes("魔王pro")) return "#BB3EFA";
  if (tagName.includes("颜值")) return "#3DA5FF";
  if (tagName.includes("人气")) return "#13AEBD";
  if (tagName.includes("大神")) return "#8BAD23";
  if (tagName.includes("魔王")) return "#FF42A1";
  if (tagName.includes("顶尖")) return "#FE4267";
  if (tagName.includes("明星")) return "#7D47FC";
  if (tagName.includes("金")) return "#D19643";
  if (tagName.includes("娱乐")) return "#477BFE";
  return "#C0C4CC";
}

/**
 * 大神列表卡片中间层：隔离屏幕级 state（筛选、语音播放状态）变化，
 * 让 GodListCard 的 memo 命中，仅重渲染播放状态实际变化的卡片。
 */
const GodCard = memo(function GodCard({
  item,
  gameIconUrl,
  playingUrl,
  onToggleVoice,
  onItemPress,
}: {
  item: GodListItem;
  gameIconUrl: string | undefined;
  playingUrl: string | null;
  onToggleVoice: (voiceUrl: string) => void;
  onItemPress: (item: GodListItem) => void;
}) {
  return (
    <GodListCard
      item={item}
      gameIconUrl={gameIconUrl}
      tagColor={item.tagColor || levelTagColor(item.tagName)}
      playingUrl={playingUrl}
      onToggleVoice={onToggleVoice}
      onPress={() => onItemPress(item)}
    />
  );
});

type GodListScreenProps = {
  active?: boolean;
  listHeader: ReactNode;
  sharedRefreshing: boolean;
  onRefreshShared: () => Promise<void>;
};

export default function GodListScreen({
  active = true,
  listHeader,
  sharedRefreshing,
  onRefreshShared,
}: GodListScreenProps) {
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const focused = useIsFocused();
  const voicePlayer = useVoicePlayer();

  // 切走频道或进入详情页时停止语音，避免后台播放器继续占用资源。
  const stopVoice = voicePlayer.stop;
  useEffect(() => {
    if (active && focused) {
      return;
    }
    stopVoice();
  }, [active, focused, stopVoice]);

  const [gameKey, setGameKey] = useState(ALL_GAME_KEY);
  const [filters, setFilters] = useState<GodFilters>(GOD_EMPTY_FILTERS);
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);
  const [filterMenuTop, setFilterMenuTop] = useState(FILTER_BAR_HEIGHT);
  const screenRef = useRef<View>(null);
  const filterBarRef = useRef<View>(null);

  const selectGame = useCallback((nextGameKey: string) => {
    setGameKey(nextGameKey);
  }, []);

  const openFilterMenu = (key: FilterKey) => {
    if (openFilter === key) {
      setOpenFilter(null);
      return;
    }
    filterBarRef.current?.measureInWindow((_, filterY, __, filterHeight) => {
      screenRef.current?.measureInWindow((___, screenY) => {
        setFilterMenuTop(filterY + filterHeight - screenY);
        setOpenFilter(key);
      });
    });
  };

  const closeFilterMenu = () => {
    setOpenFilter(null);
  };

  const activeFilterDef = active
    ? (FILTER_DEFS.find((def) => def.key === openFilter) ?? null)
    : null;

  const games = useQuery({
    queryKey: ["home-games"],
    queryFn: ({ signal }) => fetchGames(signal),
    enabled: active && focused,
  });

  const gameId = useMemo(() => {
    if (gameKey === ALL_GAME_KEY) return null;
    const hit = games.data?.find((game) => String(game.id) === gameKey);
    return hit ? hit.id : null;
  }, [gameKey, games.data]);

  /** 卡内游戏标签的图标：接口未返回游戏图标，用游戏列表按名称匹配 */
  const gameIconByName = useMemo(() => {
    const map = new Map<string, string>();
    (games.data ?? []).forEach((game) => {
      if (game.iconUrl) map.set(game.name, game.iconUrl);
    });
    return map;
  }, [games.data]);

  const gamePillItems = useMemo<GamePillItem[]>(
    () => [
      { id: ALL_GAME_KEY, label: "全部", iconUrl: null },
      ...(games.data ?? []).map((game) => ({
        id: String(game.id),
        label: game.name,
        iconUrl: game.iconUrl ?? null,
      })),
    ],
    [games.data],
  );

  const godList = useInfiniteQuery({
    queryKey: ["god-list", gameId, filters],
    enabled: active && focused,
    queryFn: ({ pageParam, signal }) =>
      fetchGodPage({
        gameId,
        filters,
        page: pageParam,
        pageSize: PAGE_SIZE,
        signal,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => {
      const fetched = allPages.reduce(
        (sum, page) => sum + page.items.length,
        0,
      );
      return fetched < lastPage.total ? allPages.length + 1 : undefined;
    },
  });

  const list = useMemo(
    () => godList.data?.pages.flatMap((page) => page.items) ?? [],
    [godList.data],
  );

  const hasFilter =
    gameKey !== ALL_GAME_KEY || Object.values(filters).some(Boolean);

  const handleItemPress = useCallback(
    (item: GodListItem) => {
      router.push({
        pathname: "/profile",
        params: {
          clubId: String(item.clubId),
          userId: String(item.userId),
          ...(item.gameName
            ? { gameId: gameKey === ALL_GAME_KEY ? "" : gameKey }
            : {}),
        },
      });
    },
    [gameKey],
  );

  const renderCard = useCallback(
    ({ item }: { item: GodListItem }) => (
      <View style={styles.cardCell}>
        <GodCard
          item={item}
          gameIconUrl={gameIconByName.get(item.gameName)}
          // 仅把播放中卡片的 voiceUrl 传入，其余卡片恒为 null：语音启停时只有新旧两张卡片重渲染。
          playingUrl={
            voicePlayer.playingUrl === item.voiceUrl && item.voiceUrl
              ? voicePlayer.playingUrl
              : null
          }
          onToggleVoice={voicePlayer.toggle}
          onItemPress={handleItemPress}
        />
      </View>
    ),
    [
      gameIconByName,
      handleItemPress,
      voicePlayer.playingUrl,
      voicePlayer.toggle,
    ],
  );

  const handleRefresh = async () => {
    await Promise.all([onRefreshShared(), godList.refetch()]);
  };

  const loadMoreGods = async () => {
    if (godList.hasNextPage && !godList.isFetchingNextPage) {
      await godList.fetchNextPage();
    }
  };

  return (
    <View ref={screenRef} style={styles.screen}>
      <FlatList
        style={styles.cardList}
        data={list}
        keyExtractor={(item) => String(item.userId)}
        renderItem={renderCard}
        ItemSeparatorComponent={CardSpacer}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {listHeader}
            <GamePillRow
              items={gamePillItems}
              activeKey={gameKey}
              onSelect={selectGame}
            />
            <View style={styles.listSheet}>
              <View ref={filterBarRef} style={styles.filterBar}>
                {FILTER_DEFS.map((def) => {
                  const filterSelected = Boolean(filters[def.key]);
                  const selected = def.options.find(
                    (option) => option.value === filters[def.key],
                  );
                  const open = active && openFilter === def.key;
                  return (
                    <View key={def.key} style={styles.filterWrap}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open }}
                        onPress={() => openFilterMenu(def.key)}
                        style={styles.filterChip}
                      >
                        <Text
                          style={[
                            styles.filterText,
                            (filterSelected || open) && styles.filterTextActive,
                            open && styles.filterTextOpen,
                          ]}
                        >
                          {filterSelected
                            ? `${def.label}·${selected?.label ?? ""}`
                            : def.label}
                        </Text>
                        <Image
                          source={
                            def.arrow === "sort"
                              ? arrowUpDownIcon
                              : arrowDownIcon
                          }
                          style={[
                            styles.filterArrowIcon,
                            (filterSelected || open) && styles.filterArrowActive,
                            def.arrow === "down" && open && styles.filterArrowOpen,
                          ]}
                        />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
            <View style={styles.listHeaderGap} />
          </View>
        }
        ListEmptyComponent={
          godList.isLoading ? (
            <LoadingState />
          ) : (
            <ListFallbackState
              kind={
                godList.isError || (offline && godList.data === undefined)
                  ? offline
                    ? "offline"
                    : "loadFailed"
                  : hasFilter
                    ? "filterEmpty"
                    : "empty"
              }
              onRetry={godList.refetch}
            />
          )
        }
        ListFooterComponent={
          list.length > 0 ? (
            <PaginationFooter
              loading={godList.isFetchingNextPage}
              hasMore={godList.hasNextPage}
              pageCount={godList.data?.pages.length}
              failed={godList.isFetchNextPageError}
              onRetry={godList.fetchNextPage}
            />
          ) : null
        }
        // 与首页俱乐部列表同口径：底部为悬浮 tab 栏和安全区留白。
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 12,
          paddingBottom: 100 + insets.bottom,
        }}
        refreshControl={
          <RefreshControl
            refreshing={
              sharedRefreshing ||
              (godList.isRefetching && !godList.isFetchingNextPage)
            }
            onRefresh={handleRefresh}
            tintColor="#FE1F4C"
          />
        }
        onEndReached={loadMoreGods}
        onEndReachedThreshold={0.2}
        onScrollBeginDrag={closeFilterMenu}
        windowSize={7}
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={50}
        initialNumToRender={6}
      />
      {activeFilterDef ? (
        <FilterMenu
          options={activeFilterDef.options}
          value={filters[activeFilterDef.key]}
          top={filterMenuTop}
          onSelect={(value) => {
            setFilters((current) => ({
              ...current,
              [activeFilterDef.key]: value,
            }));
            closeFilterMenu();
          }}
          onClose={closeFilterMenu}
        />
      ) : null}
    </View>
  );
}

function CardSpacer() {
  return <View style={styles.cardSpacer} />;
}

const GamePill = memo(function GamePill({
  id,
  label,
  iconUrl,
  active,
  onSelect,
}: {
  id: string;
  label: string;
  iconUrl: string | null;
  active: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => onSelect(id)}
      style={[styles.gamePill, active && styles.gamePillSelected]}
    >
      {iconUrl ? (
        <CachedImage
          source={{ uri: iconUrl }}
          style={styles.gameIcon}
          contentFit="cover"
        />
      ) : (
        <Image
          source={allGamesIcon}
          style={styles.gameIcon}
          contentFit="cover"
        />
      )}
      <Text
        style={[styles.gamePillText, active && styles.gamePillTextSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
});

const GamePillRow = memo(function GamePillRow({
  items,
  activeKey,
  onSelect,
}: {
  items: GamePillItem[];
  activeKey: string;
  onSelect: (id: string) => void;
}) {
  const swipePriority = useHorizontalSwipePriority();
  const renderItem = useCallback(
    ({ item }: { item: GamePillItem }) => (
      <GamePill
        id={item.id}
        label={item.label}
        iconUrl={item.iconUrl}
        active={activeKey === item.id}
        onSelect={onSelect}
      />
    ),
    [activeKey, onSelect],
  );

  return (
    <FlatList
      horizontal
      {...swipePriority}
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      showsHorizontalScrollIndicator={false}
      style={styles.gameBar}
      contentContainerStyle={styles.gameBarContent}
      initialNumToRender={10}
      maxToRenderPerBatch={10}
      windowSize={5}
    />
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F7" },
  gameBar: {
    flexGrow: 0,
  },
  gameBarContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  gamePill: {
    height: 32,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: "#FFF",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  gamePillSelected: {
    backgroundColor: "#FFF5F7",
    borderWidth: 1,
    borderColor: "#FF99AD",
  },
  gamePillText: { color: "#0D0D0F", fontSize: 12, lineHeight: 18 },
  gamePillTextSelected: { color: "#FE1F4C", fontWeight: "500" },
  gameIcon: { width: 20, height: 20, borderRadius: 4 },
  listSheet: {
    backgroundColor: "#FFF",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    paddingTop: 6,
  },
  listHeader: { marginHorizontal: -12 },
  listHeaderGap: { height: 12, backgroundColor: "#F5F6F7" },
  cardList: { backgroundColor: "#F5F6F7" },
  cardCell: {},
  cardSpacer: { height: 12 },
  filterBar: {
    flexDirection: "row",
    paddingHorizontal: 12,
    gap: 8,
  },
  filterWrap: { flex: 1, position: "relative" },
  filterChip: {
    width: "100%",
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  filterText: { color: "#656566", fontSize: 12, lineHeight: 18 },
  filterTextActive: { color: "#FE1F4C" },
  filterTextOpen: { fontWeight: "500" },
  filterArrowIcon: { width: 12, height: 12, tintColor: "#656566" },
  filterArrowActive: { tintColor: "#FE1F4C" },
  filterArrowOpen: { transform: [{ rotate: "180deg" }] },
  menuOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
  },
  menuOverlayPress: { flex: 1 },
  menuPanel: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: "#FFF",
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    paddingTop: 12,
    paddingBottom: 16,
  },
  menuOptions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
  },
  menuOption: {
    flexGrow: 1,
    flexBasis: "30%",
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 4,
    backgroundColor: "#F7F7F7",
    alignItems: "center",
    justifyContent: "center",
  },
  menuOptionSelected: { backgroundColor: "#FFF5F5" },
  menuOptionText: {
    color: "#0A0A0A",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  menuOptionTextSelected: { color: "#FE1F4C", fontWeight: "500" },
});
