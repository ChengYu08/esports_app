import type { RankingItem } from "@/features/ranking/api/ranking.types";
import { getRankingProfileParams } from "@/features/ranking/api/ranking.contract";
import {
  fetchProfileDetail,
  fetchProfileGameDetail,
} from "@/features/mine/api/profile.api";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { FadeInImage } from "@/shared/ui/FadeInImage";

const RANK_TONES = [
  { tint: "#FDE8EF", badge: "#F8D6E2", text: "#962846" },
  { tint: "#EAF0FF", badge: "#DCE7FC", text: "#36588E" },
  { tint: "#E4F4ED", badge: "#D6ECE2", text: "#2E6B55" },
];

export function ExpertRankingRow({
  item,
  board,
  active,
}: {
  item: RankingItem;
  board: "ORDER_RECEIVE" | "TURNOVER";
  active: boolean;
}) {
  const params = getRankingProfileParams(item);
  const profile = useQuery({
    queryKey: ["circle-expert-profile", item.userId, item.clubId],
    queryFn: ({ signal }) => fetchProfileDetail(params!, signal),
    enabled: active && Boolean(params),
    staleTime: 60_000,
  });
  const data = profile.data;
  const firstGame = data?.games[0];
  const skills = useQuery({
    queryKey: [
      "circle-expert-skills",
      item.userId,
      data?.clubId,
      firstGame?.gameId,
    ],
    queryFn: ({ signal }) =>
      fetchProfileGameDetail(
        {
          userId: item.userId,
          clubId: String(data!.clubId),
          gameId: String(firstGame!.gameId),
        },
        signal,
      ),
    enabled: active && Boolean(data?.clubId && firstGame),
    staleTime: 60_000,
  });
  const prices =
    skills.data?.skillCards
      .map((skill) => skill.price)
      .filter((price) => Number.isFinite(price) && price >= 0) ?? [];
  const rankTone = RANK_TONES[item.rankNo - 1];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`第${item.rankNo}名 ${item.nickname}`}
      disabled={!params}
      onPress={() => {
        if (params) {
          router.push({ pathname: "/profile", params });
        }
      }}
      style={[styles.card, rankTone && styles.highlightedCard]}
    >
      {rankTone ? (
        <LinearGradient
          pointerEvents="none"
          colors={[rankTone.tint, "#FFF"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.75, y: 0.75 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={styles.badges}>
        <View
          style={[
            styles.rank,
            rankTone && { backgroundColor: rankTone.badge },
          ]}
        >
          <Text style={[styles.rankText, rankTone && { color: rankTone.text }]}>TOP {item.rankNo}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricText}>
            {Number.isFinite(item.metricValue)
              ? item.metricValue.toLocaleString("zh-CN")
              : "—"}
            {board === "ORDER_RECEIVE" ? "单" : "钻石"}
          </Text>
        </View>
      </View>
      <View style={styles.row}>
        <FadeInImage
          source={
            item.avatar
              ? { uri: item.avatar }
              : require("../../../assets/images/icon.png")
          }
          style={styles.avatar}
          contentFit="cover"
        />
        <View style={styles.content}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {item.nickname}
            </Text>
            {data?.sex === 1 || data?.sex === 2 ? (
              <Image
                source={
                  data.sex === 1
                    ? require("../../../assets/svgs/gender-male.svg")
                    : require("../../../assets/svgs/gender-female.svg")
                }
                style={styles.gender}
              />
            ) : null}
          </View>
          <View style={styles.bottom}>
            <View style={styles.games}>
              {data?.games
                .slice(0, 3)
                .map((game) =>
                  game.iconUrl ? (
                    <Image
                      key={game.gameId}
                      source={{ uri: game.iconUrl }}
                      style={styles.game}
                    />
                  ) : null,
                )}
            </View>
            {prices.length ? (
              <Text style={styles.price}>
                {Math.min(...prices)}
                <Text style={styles.unit}> 钻石起</Text>
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 4,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
    backgroundColor: "#FFF",
    overflow: "hidden",
  },
  highlightedCard: { borderColor: "#E9EAF0" },
  badges: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 9,
  },
  rank: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: "#F0F2F6",
  },
  metric: {
    backgroundColor: "#F5F6F9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  rankText: { color: "#808897", fontSize: 10, lineHeight: 13, fontWeight: "700", letterSpacing: 0.3 },
  metricText: { color: "#626C7C", fontSize: 10, lineHeight: 13, fontWeight: "500" },
  row: { flexDirection: "row", alignItems: "center", gap: 11 },
  avatar: { width: 52, height: 52, borderRadius: 26 },
  content: { flex: 1, gap: 8 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { fontSize: 14, fontWeight: "600", color: "#30323F", flexShrink: 1 },
  gender: { width: 14, height: 14 },
  bottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  games: { flexDirection: "row", gap: 4 },
  game: { width: 22, height: 22, borderRadius: 4 },
  price: { fontSize: 15, lineHeight: 22, fontWeight: "600", color: "#FF315A" },
  unit: { fontSize: 10, fontWeight: "400", color: "#707988" },
});
