import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import type {
  Banner,
  HomeTopBannerSlot,
} from "@/features/home/api/home.types";
import {
  loopSnapOffset,
  toLogicalIndex,
  withLoopBuffers,
} from "@/features/home/banner-loop";
import { useHorizontalSwipePriority } from "@/shared/ui/HorizontalSwipePriority";
import { HomeBannerCard } from "./HomeBannerCard";

type HomeBannerCarouselProps = {
  slot: HomeTopBannerSlot;
  paused?: boolean;
};

export function HomeBannerCarousel({
  slot,
  paused = false,
}: HomeBannerCarouselProps) {
  const [width, setWidth] = useState(0);
  const height = width / (343 / 80);

  return (
    <View
      style={[
        styles.viewport,
        width > 0 ? { height } : styles.initialViewport,
      ]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 ? (
        <BannerSlides
          key={JSON.stringify([width, slot])}
          slot={slot}
          width={width}
          height={height}
          paused={paused}
        />
      ) : null}
    </View>
  );
}

function BannerSlides({
  slot,
  width,
  height,
  paused,
}: {
  slot: HomeTopBannerSlot;
  width: number;
  height: number;
  paused: boolean;
}) {
  const list = useRef<FlatList<Banner>>(null);
  const pages = slot.items;
  const data = useMemo(() => withLoopBuffers(pages), [pages]);
  const [index, setIndex] = useState(0);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", setAppState);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (
      !focused ||
      appState !== "active" ||
      dragging ||
      paused ||
      pages.length < 2
    ) {
      return;
    }
    const timer = setTimeout(() => {
      const nextPhysical = index + 2;
      list.current?.scrollToOffset({
        offset: width * nextPhysical,
        animated: true,
      });
      setIndex(toLogicalIndex(nextPhysical, pages.length));
    }, slot.intervalMs);
    return () => clearTimeout(timer);
  }, [
    appState,
    dragging,
    focused,
    index,
    pages.length,
    paused,
    slot.intervalMs,
    width,
  ]);

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const physicalIndex = Math.max(
        0,
        Math.min(
          data.length - 1,
          Math.round(event.nativeEvent.contentOffset.x / width),
        ),
      );
      const snapOffset = loopSnapOffset(physicalIndex, pages.length, width);
      if (snapOffset !== null) {
        list.current?.scrollToOffset({ offset: snapOffset, animated: false });
      }
      setIndex(toLogicalIndex(physicalIndex, pages.length));
    },
    [data.length, pages.length, width],
  );

  const renderItem = useCallback(
    ({ item, index: pageIndex }: { item: Banner; index: number }) => (
      <HomeBannerCard
        banner={item}
        label={`${slot.name} ${toLogicalIndex(pageIndex, pages.length) + 1}`}
        style={{ width, height }}
      />
    ),
    [height, pages.length, slot.name, width],
  );

  const swipePriority = useHorizontalSwipePriority();
  return (
    <>
      <FlatList
        ref={list}
        {...swipePriority}
        horizontal
        pagingEnabled
        data={data}
        renderItem={renderItem}
        keyExtractor={(_, pageIndex) => String(pageIndex)}
        showsHorizontalScrollIndicator={false}
        scrollEnabled={pages.length > 1}
        getItemLayout={(_, itemIndex) => ({
          index: itemIndex,
          length: width,
          offset: width * itemIndex,
        })}
        initialScrollIndex={pages.length > 1 ? 1 : 0}
        onScrollBeginDrag={() => setDragging(true)}
        onScrollEndDrag={() => setDragging(false)}
        onMomentumScrollEnd={handleMomentumEnd}
        initialNumToRender={2}
        windowSize={3}
      />
      {pages.length > 1 ? (
        <View pointerEvents="none" style={styles.pagination}>
          {pages.map((page, pageIndex) => (
            <View
              key={page.id}
              style={[styles.dot, index === pageIndex && styles.activeDot]}
            />
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  viewport: { width: "100%", borderRadius: 8, overflow: "hidden" },
  initialViewport: { aspectRatio: 343 / 80 },
  pagination: {
    position: "absolute",
    bottom: 6,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 4,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  activeDot: { width: 12, backgroundColor: "#FFFFFF" },
});
