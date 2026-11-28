import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getBackpackValidityText, type BackpackItem, type BackpackTagTone } from "../backpack";
import { BackpackPropPreview } from "./BackpackPropPreview";
import { backpackColors } from "./backpack-theme";

type BackpackStatusTagProps = {
  label: string;
  tone: BackpackTagTone;
};

/** 卡片左上角状态角标：使用中为品牌色，已过期 / 已回收为置灰；定位在卡片内 (8, 8) */
export function BackpackStatusTag({ label, tone }: BackpackStatusTagProps) {
  return (
    <View style={[styles.tag, tone === "active" ? styles.tagActive : styles.tagDisabled]}>
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

type BackpackGridProps<T extends { id: string }> = {
  columns: 2 | 3;
  items: readonly T[];
  renderItem: (item: T) => ReactNode;
};

// 网格距屏幕左右各 16、卡片间距 8：用单元格内边距实现，避免恰好占满一行时因像素取整被挤到下一行
const GRID_EDGE = 16;
const GRID_GAP = 8;

/** 道具卡片网格：两列大道具卡 / 三列徽章卡 */
export function BackpackGrid<T extends { id: string }>({
  columns,
  items,
  renderItem,
}: BackpackGridProps<T>) {
  return (
    <View style={styles.grid}>
      {items.map((item) => (
        <View key={item.id} style={[styles.gridCell, { width: `${100 / columns}%` }]}>
          {renderItem(item)}
        </View>
      ))}
    </View>
  );
}

type BackpackPropCardProps = {
  item: BackpackItem;
  /** 左上角状态角标，不传则不展示 */
  tag?: BackpackStatusTagProps;
  onPress: (item: BackpackItem) => void;
};

/**
 * 设计稿道具卡：白底圆角 16，内边距 8 / 8 / 16；
 * 预览 110 → 名称（14/22）→ 2 → 「来源 | 有效期」（12/18），整体高 176。
 */
export function BackpackPropCard({ item, tag, onPress }: BackpackPropCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tag ? `${item.name}，${tag.label}` : item.name}
      onPress={() => onPress(item)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <BackpackPropPreview item={item} kind="card" />
      <Text style={styles.name} numberOfLines={1}>
        {item.name}
      </Text>
      <View style={styles.meta}>
        {item.source ? (
          <>
            <Text style={[styles.metaText, styles.metaSource]} numberOfLines={1}>
              {item.source}
            </Text>
            <View style={styles.metaDivider} />
          </>
        ) : null}
        <Text style={styles.metaText} numberOfLines={1}>
          {getBackpackValidityText(item)}
        </Text>
      </View>
      {tag ? <BackpackStatusTag label={tag.label} tone={tag.tone} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tag: {
    position: "absolute",
    left: 8,
    top: 8,
    paddingVertical: 1,
    paddingHorizontal: 3,
    borderRadius: 4,
  },
  tagActive: { backgroundColor: backpackColors.brand },
  tagDisabled: { backgroundColor: backpackColors.tagDisabled },
  tagText: {
    color: "#FFFFFF",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "500",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: GRID_EDGE - GRID_GAP / 2,
  },
  gridCell: {
    paddingHorizontal: GRID_GAP / 2,
    paddingBottom: GRID_GAP,
  },
  card: {
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 16,
    alignItems: "center",
    backgroundColor: backpackColors.card,
    borderRadius: 16,
  },
  cardPressed: { opacity: 0.8 },
  name: {
    alignSelf: "stretch",
    color: backpackColors.textPrimary,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  meta: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: 2,
  },
  metaText: {
    color: backpackColors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  // 来源过长时优先截断来源，保住有效期
  metaSource: { flexShrink: 1 },
  metaDivider: {
    width: 0.5,
    height: 8,
    backgroundColor: backpackColors.divider,
  },
});
