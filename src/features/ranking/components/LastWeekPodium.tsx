import { getDDinProStyle, SYSTEM_FONT } from "@/shared/theme/typography";
import { useFonts } from "expo-font";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getRankingProfileParams } from "../api/ranking.contract";
import type { LastWeekRanking, RankingBoard, RankingItem } from "../api/ranking.types";
import { RankingAvatar } from "./RankingAvatar";

const ART_WIDTH = 382;
const ART_HEIGHT = 130;
const PLACE_WIDTH = 118;
const NUMBER_FONT = "Rank-Podium-Numbers";
const numberFonts = {
  [NUMBER_FONT]: require("../../../../assets/fonts/ranking-podium-numbers.ttf"),
};
const metricFormatter = new Intl.NumberFormat("en-US");

type PodiumPlace = {
  centerX: number;
  top: number;
  diameter: number;
  scoreColor: string;
};

type PodiumTheme = {
  image: number;
  metricLabel: string;
  places: Record<1 | 2 | 3, PodiumPlace>;
};

// 坐标以 PC 切图的三分之一尺寸为基准，头像与文字随卡片等比缩放。
const podiumThemes: Record<RankingBoard, PodiumTheme> = {
  GOD: {
    image: require("../../../../assets/images/ranking-announcement-god.png"),
    metricLabel: "神豪值",
    places: {
      1: { centerX: 193.7, top: 28.3, diameter: 58.7, scoreColor: "#B53918" },
      2: { centerX: 70.3, top: 54.3, diameter: 45.3, scoreColor: "#CDFF61" },
      3: { centerX: 315, top: 54, diameter: 45.3, scoreColor: "#FFF59B" },
    },
  },
  ORDER_RECEIVE: {
    image: require("../../../../assets/images/ranking-announcement-order-receive.png"),
    metricLabel: "接单数",
    places: {
      1: { centerX: 193.7, top: 28.7, diameter: 58.7, scoreColor: "#FFF46C" },
      2: { centerX: 69.2, top: 53, diameter: 46.3, scoreColor: "#A04C12" },
      3: { centerX: 312.2, top: 52.3, diameter: 46.3, scoreColor: "#FFF59B" },
    },
  },
  TURNOVER: {
    image: require("../../../../assets/images/ranking-announcement-turnover.png"),
    metricLabel: "流水值",
    places: {
      1: { centerX: 193.7, top: 31, diameter: 58.7, scoreColor: "#FFF46C" },
      2: { centerX: 70.3, top: 53, diameter: 44.7, scoreColor: "#B53918" },
      3: { centerX: 314.3, top: 54.3, diameter: 44.7, scoreColor: "#FFF59B" },
    },
  },
};

export function LastWeekPodium({
  data,
  board,
  loading,
  error,
  onRetry,
  onViewProfile,
}: {
  data?: LastWeekRanking;
  board: RankingBoard;
  loading: boolean;
  error: boolean;
  onRetry: () => unknown;
  onViewProfile: (item: RankingItem) => void;
}) {
  const [width, setWidth] = useState(0);
  const [fontLoaded] = useFonts(numberFonts);
  const scale = width / ART_WIDTH;
  const theme = podiumThemes[board];
  const winners = data?.boards[board] ?? [];
  const period = data?.weekStart && data?.weekEnd
    ? `${data.weekStart.replaceAll("-", ".")}–${data.weekEnd.replaceAll("-", ".")}`
    : "";

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>上周榜单</Text>
        {period ? <Text style={styles.date}>{period}</Text> : null}
      </View>
      <View
        style={styles.art}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      >
        <Image
          accessible={false}
          source={theme.image}
          recyclingKey={board}
          contentFit="fill"
          style={StyleSheet.absoluteFill}
        />
        {winners.length === 0 ? (
          <View style={styles.status}>
            {error ? (
              <Pressable accessibilityRole="button" onPress={onRetry}>
                <Text style={styles.statusText}>加载失败，点击重试</Text>
              </Pressable>
            ) : (
              <Text style={styles.statusText}>{loading ? "加载中…" : "暂无上榜数据"}</Text>
            )}
          </View>
        ) : scale > 0 && ([2, 1, 3] as const).map((rank) => {
          const winner = winners.find((item) => item.rankNo === rank);
          if (!winner) {
            return null;
          }

          const place = theme.places[rank];
          const nameSize = (rank === 1 ? 12 : 9) * scale;
          const score = Number.isFinite(winner.metricValue)
            ? metricFormatter.format(winner.metricValue)
            : "--";
          const scoreSize = Math.min(rank === 1 ? 15 : 10, 98 / score.length) * scale;
          const avatar = <RankingAvatar uri={winner.avatar} size={place.diameter * scale} />;

          return (
            <View
              key={rank}
              style={[
                styles.place,
                {
                  left: (place.centerX - PLACE_WIDTH / 2) * scale,
                  top: place.top * scale,
                  width: PLACE_WIDTH * scale,
                },
              ]}
            >
              {getRankingProfileParams(winner) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`查看${winner.nickname}的主页`}
                  onPress={() => onViewProfile(winner)}
                >
                  {avatar}
                </Pressable>
              ) : avatar}
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[
                  styles.name,
                  { fontSize: nameSize, lineHeight: nameSize * 1.2, marginTop: scale, maxWidth: 100 * scale },
                ]}
              >
                {winner.nickname}
              </Text>
              <View style={[styles.metric, { marginTop: 2 * scale }]}>
                <Text
                  allowFontScaling={false}
                  style={[styles.metricLabel, { fontSize: 9 * scale, lineHeight: 10 * scale }]}
                >
                  {theme.metricLabel}：
                </Text>
                <Text
                  allowFontScaling={false}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[
                    styles.score,
                    fontLoaded ? { fontFamily: NUMBER_FONT } : getDDinProStyle(700),
                    { color: place.scoreColor, fontSize: scoreSize, lineHeight: scoreSize * 1.15 },
                  ]}
                >
                  {score}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginHorizontal: 16 },
  heading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: 8,
    marginBottom: 6,
  },
  title: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18, fontWeight: "600", color: "#211523" },
  date: { fontFamily: SYSTEM_FONT, fontSize: 10, lineHeight: 14, color: "#656566" },
  art: { aspectRatio: ART_WIDTH / ART_HEIGHT, borderRadius: 12, overflow: "hidden", backgroundColor: "#F3F3F5" },
  place: { position: "absolute", alignItems: "center" },
  name: { fontFamily: SYSTEM_FONT, fontWeight: "700", color: "#211523", includeFontPadding: false },
  metric: { flexDirection: "row", alignItems: "baseline", maxWidth: "100%" },
  metricLabel: { fontFamily: SYSTEM_FONT, fontWeight: "700", color: "#211523", includeFontPadding: false },
  score: {
    flexShrink: 1,
    includeFontPadding: false,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 1,
    textShadowColor: "rgba(52,24,21,0.85)",
  },
  status: {
    position: "absolute",
    bottom: "5%",
    alignSelf: "center",
    borderRadius: 16,
    backgroundColor: "rgba(25,16,30,0.85)",
  },
  statusText: { fontFamily: SYSTEM_FONT, fontSize: 12, color: "#FFFFFF", paddingHorizontal: 9, paddingVertical: 3 },
});
