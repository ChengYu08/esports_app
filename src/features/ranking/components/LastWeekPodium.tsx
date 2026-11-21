import { SYSTEM_FONT } from "@/shared/theme/typography";
import { RankingAvatar } from "./RankingAvatar";
import { getRankingProfileParams } from "../api/ranking.contract";
import type { LastWeekRanking, RankingBoard, RankingItem } from "../api/ranking.types";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";

const AnimatedLinearGradient = Animated.createAnimatedComponent(LinearGradient);

export function LastWeekPodium({ data, board, loading, error, onRetry, onViewProfile }: {
  data?: LastWeekRanking; board: RankingBoard; loading: boolean; error: boolean; onRetry: () => unknown; onViewProfile: (item: RankingItem) => void;
}) {
  const winners = data?.boards[board] ?? [];
  const period = data?.weekStart && data?.weekEnd
    ? `${data.weekStart.replaceAll("-", ".")}–${data.weekEnd.replaceAll("-", ".")}` : "";
  return (
    <LinearGradient colors={["#FFE6A1", "#FFF9E8"]} style={styles.container} accessibilityLabel="上周榜单">
      <View style={styles.heading}>
        <Text style={styles.title}>上周榜单</Text>
        <Text style={styles.date}>{period}</Text>
      </View>
      <View style={styles.podium}>
        {winners.length ? [2, 1, 3].map((rank) => {
          const winner = winners.find((item) => item.rankNo === rank);
          return (
          <AnimatedLinearGradient
            key={rank}
            entering={FadeInUp.duration(360)
              .delay(rank === 1 ? 0 : rank === 2 ? 80 : 140)
              .reduceMotion(ReduceMotion.System)}
            colors={rank === 1 ? ["#FFCE64", "#FFF58D"] : rank === 2 ? ["#8692A2", "#D3DEEC"] : ["#FFAD64", "#FFD78D"]}
            style={[styles.place, rank === 1 ? styles.first : rank === 2 ? styles.second : styles.third]}
          >
            {winner ? <><View style={styles.crown}>
              <PodiumCrown rank={rank} />
              <Text style={styles.crownRank}>{rank}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`查看${winner.nickname}的主页`} disabled={!getRankingProfileParams(winner)} onPress={() => onViewProfile(winner)}><RankingAvatar uri={winner.avatar} size={38} /></Pressable>
            <Text style={styles.name} numberOfLines={1}>{winner.nickname}</Text></> : null}
          </AnimatedLinearGradient>
          );
        }) : <Pressable onPress={error ? onRetry : undefined} style={styles.status}><Text style={styles.statusText}>{error ? "加载失败，点击重试" : loading ? "加载中…" : "暂无上榜数据"}</Text></Pressable>}
      </View>
    </LinearGradient>
  );
}

function PodiumCrown({ rank }: { rank: number }) {
  const colors = rank === 1 ? ["#FFF68D", "#FFCE64"] : rank === 2 ? ["#F4F8FF", "#C4D2E2"] : ["#FFE6C6", "#FFB66F"];
  return (
    <Svg width={23} height={17} viewBox="0 0 23 17">
      <Defs>
        <SvgGradient id="crown" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors[0]} />
          <Stop offset="1" stopColor={colors[1]} />
        </SvgGradient>
      </Defs>
      <Path d="M21.3295 5.06824C20.6467 5.06824 20.0929 5.6354 20.0929 6.3353C20.0929 6.51864 20.1327 6.69192 20.2012 6.84907L15.7653 8.86916L12.0581 2.35707C12.4248 2.1372 12.6741 1.73399 12.6741 1.26706C12.6741 0.567167 12.1205 0 11.4375 0C10.7545 0 10.2009 0.567167 10.2009 1.26706C10.2009 1.72014 10.4349 2.11479 10.784 2.33868L6.80071 8.86916L2.36487 6.84907C2.43313 6.69166 2.47317 6.51864 2.47317 6.3353C2.47317 5.63566 1.9196 5.06824 1.23659 5.06824C0.553567 5.06824 0 5.6354 0 6.3353C0 7.03494 0.553567 7.60235 1.23659 7.60235C1.33707 7.60235 1.43353 7.58674 1.52697 7.56357L3.33354 15.2002C3.55373 16.1309 4.3848 16.7883 5.34128 16.7883H17.2243C18.1807 16.7883 19.0118 16.1309 19.232 15.2002L21.0386 7.56357C21.132 7.58674 21.2285 7.60235 21.329 7.60235C22.012 7.60235 22.5655 7.03519 22.5655 6.3353C22.5658 5.63566 22.0122 5.06824 21.3295 5.06824Z" fill="url(#crown)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: { height: 134, marginHorizontal: 16, borderRadius: 8, overflow: "hidden" },
  heading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 8 },
  title: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#000000", textAlign: "center" },
  date: { fontFamily: SYSTEM_FONT, fontSize: 10, lineHeight: 14, fontWeight: "400", color: "rgba(0,0,0,0.5)", textAlign: "center" },
  podium: { flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", width: "100%", maxWidth: 300, alignSelf: "center" },
  place: { flex: 1, height: 84, alignItems: "center", justifyContent: "center", paddingVertical: 6 },
  first: { height: 108, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingBottom: 8 },
  second: { height: 90, borderTopLeftRadius: 12, paddingVertical: 8 },
  third: { borderTopRightRadius: 12 },
  crown: { width: 26, height: 24, alignItems: "center", justifyContent: "center", marginBottom: -10, zIndex: 1 },
  crownRank: { position: "absolute", bottom: 3, color: "#FFFFFF", fontSize: 10, lineHeight: 12, fontWeight: "700", textAlign: "center" },
  status: { flex: 1, alignSelf: "center", alignItems: "center", justifyContent: "center" },
  statusText: { fontFamily: SYSTEM_FONT, fontSize: 12, color: "#656566" },
  name: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18, fontWeight: "500", color: "rgba(0,0,0,0.9)", marginTop: 2, paddingHorizontal: 4 },
});
