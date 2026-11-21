import { ScrollView, StyleSheet, Text } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

import { useHorizontalSwipePriority } from "@/shared/ui/HorizontalSwipePriority";

type FilterPillsProps<K extends string> = {
  items: readonly { value: K; label: string }[];
  value: K;
  onChange: (value: K) => void;
};

/** 二级筛选栏恒定高度（上 4 + 胶囊 26~28 + 下 9，另留发丝边框/像素取整余量），header 据此预留空间，切 tab 不跳动。 */
export const FILTER_BAR_HEIGHT = 42;

/**
 * 订单二级筛选胶囊行：普通订单（OrderTabs）与考核订单（ExamOrderPanel）共用同一套样式，
 * 数量多时可横向滚动；触摸期间接管手势优先级，避免外层 pager 跟着切页。
 */
export function FilterPills<K extends string>({ items, value, onChange }: FilterPillsProps<K>) {
  const swipePriority = useHorizontalSwipePriority();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.row} {...swipePriority}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected }}
            key={item.value}
            onPress={() => onChange(item.value)}
            style={({ pressed }) => [styles.pill, selected && styles.pillSelected, pressed && styles.pillPressed]}
          >
            <Text style={[styles.label, selected && styles.labelSelected]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0, backgroundColor: "#FFFFFF" },
  row: {
    height: FILTER_BAR_HEIGHT,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 9,
    flexDirection: "row",
    // 顶部对齐：胶囊贴住上边距，底部余量吸收发丝边框取整，避免胶囊底被裁切
    alignItems: "flex-start",
    gap: 12,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: "#F0F1F2",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  pillSelected: { backgroundColor: "#FFF5F7", borderColor: "#FF99AD" },
  pillPressed: { opacity: 0.65 },
  label: { color: "#656566", fontSize: 12, lineHeight: 18, fontWeight: "400" },
  labelSelected: { color: "#FE1F4C", fontSize: 12, fontWeight: "500" },
});
