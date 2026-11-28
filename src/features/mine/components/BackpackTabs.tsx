import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { backpackColors } from "./backpack-theme";

type BackpackTabsProps<T extends string> = {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
};

/**
 * 设计稿「L1 Tabs/normal」：上下留 8、高 48，选项间距 24。
 * 选中项 16/500 深色并带 12×3 品牌色下划线，未选中 16/400 灰色。
 * 页签总宽超出屏幕时可横向滑动。
 */
export function BackpackTabs<T extends string>({ options, value, onChange }: BackpackTabsProps<T>) {
  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {options.map((option) => {
          const selected = option.key === value;
          return (
            <Pressable
              key={option.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
              hitSlop={{ top: 8, bottom: 8 }}
              onPress={() => onChange(option.key)}
              style={styles.option}
            >
              <Text style={[styles.label, selected && styles.labelActive]}>{option.label}</Text>
              {selected ? <View style={styles.indicator} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 24,
  },
  // 上下各 4 + 行高 24 = 32
  option: { paddingVertical: 4 },
  label: {
    color: backpackColors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "400",
    textAlign: "center",
  },
  labelActive: {
    color: backpackColors.textPrimary,
    fontWeight: "500",
  },
  // 下划线 12×3 圆头，中心压在选项底边上（上探 1.5）
  indicator: {
    position: "absolute",
    bottom: -1.5,
    left: "50%",
    marginLeft: -6,
    width: 12,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: backpackColors.brand,
  },
});
