import Animated, { interpolate, interpolateColor, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useHorizontalSwipePriority } from "@/shared/ui/HorizontalSwipePriority";
import {
  HOME_CONTENT_TABS,
  HOME_TABS,
  type HomeContentTab,
} from "@/features/home/home-tabs";
import type {
  Game,
  GameKey,
  HomeTopBannerSlot,
  HomeTab,
} from "@/features/home/api/home.types";
import { SYSTEM_FONT } from "@/shared/theme/typography";
import { HomeContentTabs } from "./HomeContentTabs";
import { HomeTopBanner } from "./HomeBannerSections";
import { CachedImage } from "@/shared/ui/CachedImage";
import { Image } from "expo-image";
import { router } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

const allGamesIcon = require("../../../../assets/svgs/god-all-games.svg");
const searchIcon = require("../../../../assets/svgs/h_search.svg");
const tabLeftCorner = require("../../../../assets/svgs/h_tab_left.svg");
const tabRightCorner = require("../../../../assets/svgs/h_tab_right.svg");
type HomeHeaderProps = {
  contentTab: HomeContentTab;
  onContentTabChange: (tab: HomeContentTab) => void;
  game: GameKey;
  games: Game[];
  filterError?: boolean;
  onRetryFilters: () => void;
  bannerSlot: HomeTopBannerSlot | null;
  bannerPaused?: boolean;
  onGameChange: (game: GameKey) => void;
};

export function HomeHeader({
  contentTab,
  onContentTabChange,
  game,
  games,
  filterError,
  onRetryFilters,
  bannerSlot,
  bannerPaused = false,
  onGameChange,
}: HomeHeaderProps) {
  /** "全部" 与游戏项结构对齐，交给同一个虚拟化行渲染。 */
  const gameTabItems = useMemo<HomeGameTabItem[]>(
    () => [
      { id: "", label: "全部", iconUrl: null, category: 0 },
      ...games.map((item) => ({
        id: String(item.id),
        label: item.name,
        iconUrl: item.iconUrl ?? null,
        category: item.category ?? 0,
      })),
    ],
    [games],
  );

  return (
    <>
      <HomeTopBanner slot={bannerSlot} paused={bannerPaused} />
      <HomeContentTabs
        value={contentTab}
        onChange={onContentTabChange}
      />
      {contentTab === "club" ? (
        <>
          {filterError ? (
            <Pressable
              accessibilityRole="button"
              onPress={onRetryFilters}
              style={styles.filterRetry}
            >
              <Text style={styles.filterRetryText}>筛选项加载失败，点击重试</Text>
            </Pressable>
          ) : null}
          <HomeGameTabBar
            items={gameTabItems}
            activeKey={game}
            onSelect={onGameChange}
          />
        </>
      ) : null}
    </>
  );
}

type HomeGameTabItem = {
  id: string;
  label: string;
  iconUrl: string | null;
  category: number;
};

const homeGameTabKey = (item: HomeGameTabItem) => item.id || "all";

/** 游戏行横向虚拟化：游戏数量增长后只渲染窗口内的 tab；选中变化时自动滚到可视区中间。 */
const HomeGameTabBar = memo(function HomeGameTabBar({
  items,
  activeKey,
  onSelect,
}: {
  items: HomeGameTabItem[];
  activeKey: GameKey;
  onSelect: (gameKey: GameKey) => void;
}) {
  const swipePriority = useHorizontalSwipePriority();
  const listRef = useRef<FlatList<HomeGameTabItem>>(null);
  useEffect(() => {
    const index = items.findIndex((item) => item.id === activeKey);
    if (index < 0) {
      return;
    }
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
  }, [activeKey, items]);
  const onScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      listRef.current?.scrollToOffset({
        offset: Math.max(0, info.index * info.averageItemLength),
        animated: true,
      });
    },
    [],
  );
  const renderItem = useCallback(
    ({ item }: { item: HomeGameTabItem }) => (
      <HomeGameTab
        id={item.id}
        label={item.label}
        iconUrl={item.iconUrl}
        category={item.category}
        active={item.id === activeKey}
        onSelect={onSelect}
      />
    ),
    [activeKey, onSelect],
  );
  return (
    <FlatList
      ref={listRef}
      horizontal
      {...swipePriority}
      data={items}
      keyExtractor={homeGameTabKey}
      renderItem={renderItem}
      onScrollToIndexFailed={onScrollToIndexFailed}
      showsHorizontalScrollIndicator={false}
      style={styles.gameTabs}
      contentContainerStyle={styles.gameTabsContent}
      initialNumToRender={10}
      maxToRenderPerBatch={10}
      windowSize={5}
    />
  );
});

const HomeGameTab = memo(function HomeGameTab({
  id,
  label,
  iconUrl,
  category,
  active,
  onSelect,
}: {
  id: string;
  label: string;
  iconUrl: string | null;
  category: number;
  active: boolean;
  onSelect: (gameKey: GameKey) => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={() => onSelect(id)}
      style={[styles.gameTab, active && styles.gameTabSelected]}
    >
      {id === "" ? (
        <Image source={allGamesIcon} style={styles.allGamesIcon} contentFit="contain" />
      ) : (
        <View
          style={[
            styles.gameLogo,
            { backgroundColor: category === 1 ? "#3ec8a5" : "#ecb34f" },
          ]}
        >
          {iconUrl ? (
            <CachedImage source={{ uri: iconUrl }} style={styles.gameIcon} />
          ) : (
            <Text style={styles.gameLogoText}>△</Text>
          )}
        </View>
      )}
      <Text style={[styles.gameLabel, active && styles.gameLabelSelected]}>
        {label}
      </Text>
      {active && (
        <>
          <View style={styles.gameIndicator} />
          <Image
            source={tabLeftCorner}
            style={[styles.tabCorner, styles.tabCornerLeft]}
            pointerEvents="none"
          />
          <Image
            source={tabRightCorner}
            style={[styles.tabCorner, styles.tabCornerRight]}
            pointerEvents="none"
          />
        </>
      )}
    </Pressable>
  );
});

export function HomeTopBar({
  tab,
  contentTab,
  onTabChange,
  progress,
}: {
  tab: HomeTab;
  contentTab: HomeContentTab;
  onTabChange: (tab: HomeTab) => void;
  progress: SharedValue<number>;
}) {
  const [layouts, setLayouts] = useState<Record<number, { x: number; width: number }>>({});
  const tabs = useMemo(() => {
    const contentLabel =
      HOME_CONTENT_TABS.find((item) => item.key === contentTab)?.label ?? "首页";
    return HOME_TABS.map((item) =>
      item.key === "home" ? { ...item, label: contentLabel } : item,
    );
  }, [contentTab]);
  const { input, widths, centers, ready } = useMemo(() => {
    const input = tabs.map((_, index) => index);
    const widths = tabs.map(({ label }) => label.length * 17);
    const centers = tabs.map((_, index) => {
      const layout = layouts[index];
      return layout ? layout.x + layout.width / 2 : 0;
    });
    return { input, widths, centers, ready: Object.keys(layouts).length === tabs.length };
  }, [layouts, tabs]);
  const indicatorStyle = useAnimatedStyle(() => {
    if (input.length === 1) {
      const width = widths[0] ?? 0;
      return {
        opacity: ready ? 1 : 0,
        width,
        transform: [{ translateX: (centers[0] ?? 0) - width / 2 }],
      };
    }
    const width = interpolate(progress.value, input, widths, "clamp");
    return {
      opacity: ready ? 1 : 0,
      width,
      transform: [{
        translateX:
          interpolate(progress.value, input, centers, "clamp") - width / 2,
      }],
    };
  }, [input, centers, ready, widths]);
  const onTabLayout = useCallback((index: number, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setLayouts((current) => current[index]?.x === x && current[index]?.width === width
      ? current : { ...current, [index]: { x, width } });
  }, []);
  return (
    <View style={styles.topBar}>
      <View style={styles.topTabs}>
        <Animated.View pointerEvents="none" style={[styles.line, indicatorStyle]} />
        {tabs.map(({ key, label }, index) => (
          <Tab key={key} progress={progress} index={index} onLayout={(event) => onTabLayout(index, event)} label={label} selected={tab === key} onPress={() => onTabChange(key)} />
        ))}
      </View>
      {tab !== "circle" ? (
        <View style={styles.actions}>
          <Pressable accessibilityLabel="搜索" style={styles.search} onPress={() => router.push({ pathname: "/search", params: { type: "club" } })}>
            <Image source={searchIcon} style={styles.searchIcon} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Tab({
  progress,
  index,
  onLayout,
  label,
  selected,
  onPress,
}: {
  progress: SharedValue<number>;
  index: number;
  onLayout: (event: LayoutChangeEvent) => void;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const animatedTextStyle = useAnimatedStyle(() => {
    const amount = Math.max(0, 1 - Math.abs(progress.value - index));
    return {
      color: interpolateColor(amount, [0, 1], ["#CACACC", "#0D0D0F"]),
      transform: [{ scale: interpolate(amount, [0, 1], [0.9, 1]) }],
    };
  });
  return (
    <Pressable
      accessibilityRole="tab"
      onLayout={onLayout}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.tab}
    >
      <Animated.Text style={[styles.tabText, animatedTextStyle]}>
        {label}
      </Animated.Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topBar: {
    height: 44,
    paddingLeft: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  // 顶部频道。
  topTabs: { flexDirection: "row", gap: 16, height: "100%" },
  tab: { justifyContent: "center", minWidth: 42, position: "relative" },
  tabText: {
    fontFamily: SYSTEM_FONT,
    color: "#CACACC",
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "700",
  },
  tabSelected: {
    fontFamily: SYSTEM_FONT,
    color: "#FE1F4C",
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "700",
  },
  line: {
    position: "absolute",
    bottom: 11,
    left: 0,
    height: 6,
    borderRadius: 2,
    backgroundColor: "#FFC2CE",
  },
  actions: { alignItems: "center", flexDirection: "row", gap: 10, height: "100%", paddingRight: 12 },
  search: { alignItems: "center", height: 44, justifyContent: "center", width: 40 },
  searchIcon: { width: 18, height: 18 },
  gameTabs: { height: 42 },
  gameTabsContent: {
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  gameTab: {
    flexShrink: 0,
    height: 42,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    position: "relative",
  },
  gameTabSelected: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  allGamesIcon: { width: 20, height: 20 },
  gameLogo: {
    width: 16,
    height: 16,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  gameLogoText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  gameIcon: { width: 16, height: 16, borderRadius: 4 },
  gameLabel: {
    fontFamily: SYSTEM_FONT,
    color: "#999",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
    flexShrink: 0,
  },
  gameLabelSelected: { color: "#0A0A0A", fontWeight: "500" },
  filterRetry: { alignSelf: "flex-start", paddingHorizontal: 16, paddingVertical: 8 },
  filterRetryText: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18, color: "#979799" },
  gameIndicator: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: "#fff",
  },
  tabCorner: { position: "absolute", width: 17, height: 17, bottom: -1 },
  tabCornerLeft: { left: -16 },
  tabCornerRight: { right: -16 },
});
