import { createContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ViewToken } from "react-native";

export const ListRowAnimationsEnabled = createContext(true);
export const rowAnimationViewability = { itemVisiblePercentThreshold: 1 };
function createRowVisibility() {
  let visibleKeys = new Set<string>();
  const listeners = new Set<() => void>();
  function setVisibleKeys(keys: Set<string>) {
    if (keys.size === visibleKeys.size && [...keys].every((key) => visibleKeys.has(key))) {
      return;
    }
    visibleKeys = keys;
    listeners.forEach((listener) => listener());
  }
  return {
    updateVisibleRows({ viewableItems }: { viewableItems: ViewToken[] }) {
      setVisibleKeys(new Set(viewableItems.filter((item) => item.isViewable).map((item) => item.key)));
    },
    setVisibleKeys,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    isVisible: (key: string) => visibleKeys.has(key),
  };
}

/** 每行只订阅自己的可见状态，滚动时无需重渲染整个页面。 */
export function useAnimationRowVisibility(scope?: string) {
  // 同一屏可能切换会话或房间，旧列表的可见项不能带入新列表。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => createRowVisibility(), [scope]);
}

function createVerticalAnimationRows(visibility: ReturnType<typeof createRowVisibility>, contentPaddingTop: number) {
  const rows = new Map<string, { top: number; bottom: number }>();
  let scrollTop = 0;
  let viewportHeight = 0;
  function updateVisibleKeys() {
    const keys = new Set<string>();
    if (viewportHeight > 0) {
      const scrollBottom = scrollTop + viewportHeight;
      for (const [key, { top, bottom }] of rows) {
        if (bottom > top && top < scrollBottom && bottom > scrollTop) {
          keys.add(key);
        }
      }
    }
    visibility.setVisibleKeys(keys);
  }
  return {
    visibility,
    onRowLayout(key: string, { nativeEvent }: LayoutChangeEvent) {
      const { y, height } = nativeEvent.layout;
      const top = y + contentPaddingTop;
      rows.set(key, { top, bottom: top + height });
      updateVisibleKeys();
    },
    onLayout({ nativeEvent }: LayoutChangeEvent) {
      viewportHeight = nativeEvent.layout.height;
      updateVisibleKeys();
    },
    onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
      scrollTop = nativeEvent.contentOffset.y;
      viewportHeight = nativeEvent.layoutMeasurement.height;
      updateVisibleKeys();
    },
  };
}

/** 麦位网格保留原有布局，用实际测量的纵向范围判断是否进入滚动视口。 */
export function useVerticalAnimationRows(scope?: string, contentPaddingTop = 0) {
  const visibility = useAnimationRowVisibility(scope);
  return useMemo(() => createVerticalAnimationRows(visibility, contentPaddingTop), [contentPaddingTop, visibility]);
}

export function ListAnimationRow({ visibility, rowKey, active, children }: {
  visibility: ReturnType<typeof createRowVisibility>;
  rowKey: string;
  active: boolean;
  children: ReactNode;
}) {
  const isVisible = useSyncExternalStore(visibility.subscribe, () => visibility.isVisible(rowKey), () => false);
  return <ListRowAnimationsEnabled.Provider value={active && isVisible}>{children}</ListRowAnimationsEnabled.Provider>;
}

export function useAppAnimationsActive() {
  const [state, setState] = useState(() => AppState.currentState);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", setState);
    return () => subscription.remove();
  }, []);
  return state === "active";
}
