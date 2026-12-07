import { Image } from "expo-image";
import { UserNickname } from "@/features/auth/UserNickname";
import { useAuthStore } from "@esports/auth";
import { getDDinProStyle, SYSTEM_FONT } from "@/shared/theme/typography";
import { StyleSheet, Text, View } from "react-native";
import type { MyRanking, RankingBoard } from "../api/ranking.types";
import { formatRankingMetric } from "../ranking.config";
import { RankingAvatar } from "./RankingAvatar";

const wealthInvisibleIcon = require("../../../../assets/svgs/member/member-icon-wealth.svg");

export function MyRankingCard({
  rank,
  board,
  avatar,
  nickname,
  wealthInvisible = false,
}: {
  rank: MyRanking;
  board: RankingBoard;
  avatar?: string;
  nickname?: string;
  wealthInvisible?: boolean;
}) {
  const userId = useAuthStore((state) => state.user?.id);
  const rankNo = board === "GOD" && rank.rankNo != null && rank.rankNo > 30 ? null : rank.rankNo;
  return (
    <View style={styles.card}>
      <View style={styles.rankColumn}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.rank, board === "GOD" && styles.godRank, board === "GOD" && rankNo == null && styles.unranked]}>
          {rankNo == null
            ? "未上榜"
            : board === "GOD" ? String(rankNo) : String(rankNo).padStart(2, "0")}
        </Text>
        <Text style={styles.rankLabel}>我的排名</Text>
      </View>
      <View style={styles.identity}>
        <RankingAvatar userId={userId} uri={avatar} size={32} />
        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            <UserNickname userId={userId} numberOfLines={1} style={styles.nickname}>
              {nickname || "我"}
            </UserNickname>
            {wealthInvisible ? <View accessible accessibilityLabel="财富隐身权益已开启"><Image source={wealthInvisibleIcon} tintColor="#FE1F4C" contentFit="contain" style={styles.invisibleIcon} /></View> : null}
          </View>
        </View>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={styles.metric}
      >
        {rank.metricValue === 0 && board !== "GOD"
          ? "—"
          : formatRankingMetric(rank.metricValue, board)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 66,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E9E9EB",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 3,
  },
  rankColumn: {
    width: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  rank: {
    width: "100%",
    fontSize: 14,
    lineHeight: 22,
    color: "#FF99AD",
    textAlign: "center",
    ...getDDinProStyle(600),
  },
  godRank: { color: "#FE1F4C" },
  unranked: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18, fontWeight: "500" },
  rankLabel: {
    width: "100%",
    fontFamily: SYSTEM_FONT,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "500",
    color: "#0D0D0F",
    textAlign: "center",
  },
  identity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  nickname: {
    flexShrink: 1,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
    color: "#0D0D0F",
  },
  identityText: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  invisibleIcon: { width: 14, height: 14 },
  metric: {
    width: 64,
    fontSize: 16,
    lineHeight: 20,
    color: "#0D0D0F",
    textAlign: "right",
    ...getDDinProStyle(600),
  },
});
