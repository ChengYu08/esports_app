import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { backpackColors } from "./backpack-theme";

type BackpackTabsProps<T extends string> = {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  progress: SharedValue<number>;
};

export function BackpackTabs<T extends string>({ options, value, onChange, progress }: BackpackTabsProps<T>) {
  const scroll = useRef<ScrollView>(null);
  const [viewport, setViewport] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [layouts, setLayouts] = useState<Record<number, { x: number; width: number }>>({});
  const selectedIndex = options.findIndex((option) => option.key === value);
  const centers = useMemo(() => options.map((_, index) => (layouts[index]?.x ?? 0) + (layouts[index]?.width ?? 0) / 2), [layouts, options]);
  const indices = useMemo(() => options.map((_, index) => index), [options]);
  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: Object.keys(layouts).length === options.length ? 1 : 0,
    transform: [{ translateX: interpolate(progress.value, indices, centers, "clamp") - 6 }],
  }), [centers, indices, layouts, options.length]);
  useEffect(() => {
    const layout = layouts[selectedIndex];
    if (!layout || !viewport) {
      return;
    }
    const target = Math.max(0, Math.min(contentWidth - viewport, layout.x + layout.width / 2 - viewport / 2));
    scroll.current?.scrollTo({ x: target, animated: true });
  }, [selectedIndex, layouts, viewport, contentWidth]);

  return (
    <View style={styles.wrap}>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} onLayout={(event) => setViewport(event.nativeEvent.layout.width)} onContentSizeChange={(width) => setContentWidth(width)}>
        <View style={styles.row}>
          {options.map((option, index) => {
            const selected = option.key === value;
            return (
              <Pressable key={option.key} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(option.key)} style={styles.option} onLayout={(event) => {
                const { x, width } = event.nativeEvent.layout;
                setLayouts((previous) => previous[index]?.x === x && previous[index]?.width === width ? previous : { ...previous, [index]: { x, width } });
              }}>
                <Text style={[styles.label, selected && styles.labelActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
          <Animated.View pointerEvents="none" style={[styles.indicator, indicatorStyle]} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 8, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 24 },
  option: { paddingTop: 4, paddingBottom: 6 },
  label: { color: backpackColors.textSecondary, fontSize: 16, lineHeight: 24, fontWeight: "400", textAlign: "center" },
  labelActive: { color: backpackColors.textPrimary, fontWeight: "500" },
  indicator: { position: "absolute", bottom: 0.5, left: 0, width: 12, height: 3, borderRadius: 1.5, backgroundColor: backpackColors.brand },
});
