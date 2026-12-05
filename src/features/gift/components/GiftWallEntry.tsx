import { useAuthStore } from "@esports/auth";
import { Gift24Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { fetchGiftWall } from "../gift.api";

/** 账号卡片的礼物墙入口，与个人主页共用查询缓存和点亮数量口径。 */
export function GiftWallEntry({ userId, active, onPress, dark = false, expanded = false }: {
  userId: string;
  active: boolean;
  onPress: () => void;
  dark?: boolean;
  expanded?: boolean;
}) {
  const token = useAuthStore((state) => state.accessToken);
  const wall = useQuery({
    queryKey: ["gift", "wall", userId, token],
    queryFn: ({ signal }) => fetchGiftWall(userId, token, signal),
    enabled: active && Boolean(userId),
    // 每次重新打开都刷新，避免沿用全局缓存时效而漏掉刚收到的礼物。
    staleTime: 0,
  });
  // 列表包含已点亮的历史礼物，按实际可见项统计，避免与主页展示不一致。
  const summary = wall.data
    ? `点亮 ${wall.data.gifts.filter((item) => item.lit).length}/${wall.data.gifts.length}`
    : wall.isError ? "加载失败，点击重试" : "加载中…";
  const retry = !wall.data && wall.isError;
  // 与礼物墙分组顺序一致：已点亮优先，同组沿用接口顺序。
  const gifts = [...(wall.data?.gifts ?? [])].sort((a, b) => Number(b.lit) - Number(a.lit)).slice(0, 3);

  function handlePress() {
    if (retry) {
      wall.refetch();
      return;
    }
    onPress();
  }

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={retry ? "重试加载礼物墙" : "查看礼物墙"} onPress={handlePress} style={[styles.entry, expanded && styles.expandedEntry, dark && styles.darkEntry]}>
      {!expanded ? <View style={styles.icon}>{gifts[0]?.gift.iconUrl ? <Image source={{ uri: gifts[0].gift.iconUrl }} style={styles.giftImage} contentFit="contain" /> : <Gift24Regular width={32} height={32} color="#A6A6AD" />}</View> : null}
      <View style={styles.copy}>
        <Text style={[styles.title, dark && styles.darkTitle]}>礼物墙</Text>
        <Text numberOfLines={1} style={[styles.summary, dark && styles.darkSummary]}>{summary}</Text>
      </View>
      {expanded ? <View style={styles.gifts}>
        {gifts.length ? gifts.map((item, index) => <View key={index} style={styles.icon}><Image source={{ uri: item.gift.iconUrl }} style={styles.giftImage} contentFit="contain" /></View>) : <View style={styles.icon}><Gift24Regular width={32} height={32} color="#A6A6AD" /></View>}
      </View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  darkEntry: { backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 16 },
  darkTitle: { color: "#FFFFFF" },
  darkSummary: { color: "rgba(255,255,255,0.54)" },
  entry: { flexDirection: "row", alignItems: "center", gap: 4, padding: 12, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.05)" },
  expandedEntry: { gap: 8, paddingHorizontal: 16, borderRadius: 16 },
  gifts: { flexDirection: "row", gap: 4 },
  icon: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  giftImage: { width: 40, height: 40 },
  copy: { flex: 1, minWidth: 0 },
  title: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  summary: { color: "#656566", fontSize: 12, lineHeight: 18 },
});
