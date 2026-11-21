import Animated, { interpolate, interpolateColor, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, type LayoutChangeEvent } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

import type { OrderTopTab } from "../order-top-tabs";

type OrderTopTabsProps = {
  tabs: OrderTopTab[];
  /** pager 滑动进度（position + offset），驱动指示条与选中色跟随手势过渡 */
  progress: SharedValue<number>;
  /** 当前激活 tab 的 key，字号字重随点选切换 */
  activeKey: string | undefined;
  onSelect: (tab: OrderTopTab) => void;
};

const INDICATOR_WIDTH = 12;

/**
 * 订单页顶部一级 tab 栏（对齐首页顶部栏的手感）：
 * - 红色指示条为单条，随 pager 进度在 tab 中心之间滑动；
 * - 选中 tab 变化时自动滚动到可视区中间，内容不够宽时夹在边缘（尽量但不强求）。
 */
export const OrderTopTabs = memo(function OrderTopTabs({ tabs, progress, activeKey, onSelect }: OrderTopTabsProps) {
  const scrollRef = useRef<ScrollView>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [layouts, setLayouts] = useState<Record<string, { left: number; width: number }>>({});
  const ready = tabs.every((tab) => layouts[tab.key]);
  const onBarLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportWidth(event.nativeEvent.layout.width);
  }, []);
  const onContentSizeChange = useCallback((width: number) => {
    setContentWidth((current) => (current === width ? current : width));
  }, []);
  const onTabLayout = useCallback((key: string, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setLayouts((current) => current[key]?.left === x && current[key]?.width === width
      ? current
      : { ...current, [key]: { left: x, width } });
  }, []);
  // 选中 tab 滚向可视区中间，两端夹紧；内容比视口窄时无需滚动
  useEffect(() => {
    const layout = activeKey ? layouts[activeKey] : undefined;
    if (!layout || viewportWidth <= 0 || contentWidth <= 0) {
      return;
    }
    const center = layout.left + layout.width / 2;
    const maxScroll = Math.max(0, contentWidth - viewportWidth);
    const target = Math.max(0, Math.min(maxScroll, center - viewportWidth / 2));
    scrollRef.current?.scrollTo({ x: target, animated: true });
  }, [activeKey, layouts, viewportWidth, contentWidth]);
  const input = tabs.map((_, index) => index);
  const indicatorStyle = useAnimatedStyle(() => {
    const centers = tabs.map((tab) => {
      const layout = layouts[tab.key];
      return layout ? layout.left + layout.width / 2 : 0;
    });
    return {
      opacity: ready ? 1 : 0,
      transform: [{ translateX: interpolate(progress.value, input, centers, "clamp") - INDICATOR_WIDTH / 2 }],
    };
  }, [input, layouts, ready, tabs]);
  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.content}
      onLayout={onBarLayout}
      onContentSizeChange={onContentSizeChange}
    >
      {tabs.map((tab, index) => (
        <Tab
          key={tab.key}
          tab={tab}
          index={index}
          progress={progress}
          selected={tab.key === activeKey}
          onLayout={onTabLayout}
          onSelect={onSelect}
        />
      ))}
      {/* 指示条挂在内容坐标系里（随内容滚动），沿 tab 中心滑动；bottom 8 对齐 tab（高 34 在 50 高容器内居中）底边 */}
      <Animated.View pointerEvents="none" style={[styles.indicator, indicatorStyle]} />
    </ScrollView>
  );
});

/**
 * 二级筛选栏的叠层：透明度与 tab 标题同一套渐隐渐显（amount = 1 - |progress - index|），
 * 仅当前 tab 的层可交互，滑动中两层交叠时自然交叉过渡。
 */
export function OrderFilterBarLayer({ index, progress, interactive, children }: {
  index: number;
  progress: SharedValue<number>;
  interactive: boolean;
  children: ReactNode;
}) {
  const layerStyle = useAnimatedStyle(() => {
    const amount = Math.max(0, 1 - Math.abs(progress.value - index));
    return { opacity: amount };
  }, [index]);
  return (
    <Animated.View pointerEvents={interactive ? "auto" : "none"} style={[StyleSheet.absoluteFill, layerStyle]}>
      {children}
    </Animated.View>
  );
}

const Tab = memo(function Tab({
  tab,
  index,
  progress,
  selected,
  onLayout,
  onSelect,
}: {
  tab: OrderTopTab;
  index: number;
  progress: SharedValue<number>;
  selected: boolean;
  onLayout: (key: string, event: LayoutChangeEvent) => void;
  onSelect: (tab: OrderTopTab) => void;
}) {
  const textStyle = useAnimatedStyle(() => {
    const amount = Math.max(0, 1 - Math.abs(progress.value - index));
    return {
      color: interpolateColor(amount, [0, 1], ["#656566", "#0D0D0F"]),
    };
  }, [index]);
  const handleLayout = useCallback((event: LayoutChangeEvent) => onLayout(tab.key, event), [onLayout, tab.key]);
  const handlePress = useCallback(() => onSelect(tab), [onSelect, tab]);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onLayout={handleLayout}
      onPress={handlePress}
      style={styles.tab}
    >
      <Animated.Text style={[styles.label, selected && styles.labelActive, textStyle]}>{tab.label}</Animated.Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  bar: { flexGrow: 0, backgroundColor: "#FFFFFF" },
  content: {
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 24,
    height: 50,
  },
  tab: { height: 34, justifyContent: "center", alignItems: "center" },
  label: { color: "#656566", fontSize: 14, lineHeight: 22, fontWeight: "400" },
  labelActive: { color: "#0D0D0F", fontWeight: "600", fontSize: 16 },
  indicator: {
    position: "absolute",
    bottom: 8,
    left: 0,
    width: INDICATOR_WIDTH,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#FE1F4C",
  },
});
