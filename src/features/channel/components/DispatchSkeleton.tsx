import { StyleSheet, View } from "react-native";
import { Skeleton } from "@/shared/ui/Skeleton";

/** 代客下单进房加载骨架：按表单形状占位（对齐首页/大神页的 shimmer 骨架风格，保持布局稳定） */
export function DispatchSkeleton() {
  return <View accessibilityLabel="页面加载中" accessibilityRole="progressbar" accessibilityState={{ busy: true }} style={styles.content}>
    <View style={styles.card}>
      <View style={styles.field}>
        <Skeleton width={65} height={18} radius={6} />
        <Skeleton style={styles.grow} height={32} radius={4} />
      </View>
      <View style={styles.field}>
        <Skeleton width={65} height={18} radius={6} />
        <View style={styles.gameList}>
          <Skeleton width={104} height={32} radius={4} />
          <Skeleton width={120} height={32} radius={4} />
          <Skeleton width={96} height={32} radius={4} />
        </View>
      </View>
      <View style={styles.field}>
        <Skeleton width={65} height={18} radius={6} />
        <Skeleton style={styles.grow} height={32} radius={4} />
      </View>
      <View style={styles.field}>
        <Skeleton width={65} height={18} radius={6} />
        <Skeleton width={104} height={28} radius={999} />
        <Skeleton width={28} height={18} radius={6} />
      </View>
      <View style={styles.field}>
        <Skeleton width={65} height={18} radius={6} />
        <Skeleton style={styles.grow} height={32} radius={8} />
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  // 与正式表单页同构：tabs 下 8px 灰色间隔 + 一张白色表单卡（padding 16、字段间距 16）
  content: { flex: 1, paddingTop: 8 },
  card: { backgroundColor: "white", padding: 16, gap: 16 },
  field: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  grow: { flex: 1 },
  gameList: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
