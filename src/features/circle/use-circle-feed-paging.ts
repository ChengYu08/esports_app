import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
type FeedList = { scrollToOffset: (options: { offset: number; animated: boolean }) => void };
type PagingOptions = {
  listRef: RefObject<FeedList | null>;
  feedKey: string;
  height: number;
  count: number;
  activeIndex: number;
  onPageChange: (index: number) => void;
};

/** 原生按卡片高度吸附；静止后校正残余偏移，兼容没有惯性事件的慢拖和手势中断。 */
export function useCircleFeedPaging({ listRef, feedKey, height, count, activeIndex, onPageChange }: PagingOptions) {
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);
  const offset = useRef(0);
  const previousLayout = useRef({ feedKey, height });

  const clearIdleTimer = useCallback(() => {
    if (idleTimer.current !== null) {
      clearTimeout(idleTimer.current);
      idleTimer.current = null;
    }
  }, []);

  const settle = useCallback(() => {
    clearIdleTimer();
    if (dragging.current || height <= 0 || count === 0) {
      return;
    }
    const index = Math.max(0, Math.min(Math.round(offset.current / height), count - 1));
    const target = index * height;
    if (Math.abs(offset.current - target) > 1) {
      listRef.current?.scrollToOffset({ offset: target, animated: false });
      offset.current = target;
    }
    if (index !== activeIndex) {
      onPageChange(index);
    }
  }, [activeIndex, clearIdleTimer, count, height, listRef, onPageChange]);

  const scheduleSettle = useCallback(() => {
    clearIdleTimer();
    idleTimer.current = setTimeout(settle, 160);
  }, [clearIdleTimer, settle]);

  useEffect(() => {
    const previous = previousLayout.current;
    previousLayout.current = { feedKey, height };
    // 列表尺寸变化时保持当前页，不能沿用旧高度对应的滚动偏移。
    if (previous.feedKey === feedKey && previous.height > 0 && previous.height !== height && height > 0) {
      offset.current = activeIndex * height;
      listRef.current?.scrollToOffset({ offset: offset.current, animated: false });
    }
    return clearIdleTimer;
  }, [activeIndex, clearIdleTimer, feedKey, height, listRef]);

  useEffect(() => {
    dragging.current = false;
    offset.current = 0;
    return clearIdleTimer;
  }, [clearIdleTimer, feedKey]);

  return {
    snapToInterval: height,
    snapToAlignment: "start" as const,
    decelerationRate: "fast" as const,
    disableIntervalMomentum: true,
    maintainVisibleContentPosition: { disabled: true },
    contentInsetAdjustmentBehavior: "never" as const,
    scrollEventThrottle: 32,
    onScrollBeginDrag: () => {
      dragging.current = true;
      clearIdleTimer();
    },
    onScroll: (event: ScrollEvent) => {
      offset.current = event.nativeEvent.contentOffset.y;
      if (idleTimer.current !== null) {
        scheduleSettle();
      }
    },
    onScrollEndDrag: (event: ScrollEvent) => {
      dragging.current = false;
      offset.current = event.nativeEvent.contentOffset.y;
      scheduleSettle();
    },
    onMomentumScrollBegin: () => {
      clearIdleTimer();
    },
    onMomentumScrollEnd: (event: ScrollEvent) => {
      offset.current = event.nativeEvent.contentOffset.y;
      settle();
    },
  };
}
