import type { Club } from "@/features/home/api/home.types";
import { computeGameIconLayout } from "@/features/mine/utils/game-icons-layout";
import { colors } from "@/shared/theme/tokens";
import { FadeInImage } from "@/shared/ui/FadeInImage";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

const icons = {
  user: require("../../../../assets/svgs/h_user.svg"),
  id: require("../../../../assets/svgs/club-id.svg"),
};

// 角标渐变为静态元素，提升到模块级共享，避免每张卡片渲染时重复创建。
const tagGradient = (
  <LinearGradient
    colors={["#FF8C6C", "#F92E7F"]}
    start={{ x: 0, y: 0.5 }}
    end={{ x: 1, y: 0.5 }}
    style={StyleSheet.absoluteFill}
  />
);

export const ClubCard = memo(function ClubCard({
  club,
  onSelect,
}: {
  club: Club;
  onSelect?: (club: Club) => void;
}) {
  const colors = ["#24354b", "#4a2637", "#2e4650", "#493e2e"];
  const hue = colors[Number(club.id.match(/\d+$/)?.[0] ?? 0) % 4];
  const handlePress = () => {
    onSelect?.(club);
    router.push({ pathname: "/club/[id]", params: { id: club.id } });
  };

  // 优先使用服务端批量返回的人数排序；旧数据缺人数时沿用接口顺序，避免逐卡查询。
  // 卡片最多展示排序后的前 3 个游戏。
  const games = [...(club.games ?? [])]
    .filter((game) => game.iconUrl)
    .sort((a, b) => (b.companionCount ?? -1) - (a.companionCount ?? -1));
  const gamesLayout = computeGameIconLayout(games.length);
  const shownGames = games.slice(0, gamesLayout.shown);

  return (
    <Pressable
      accessibilityLabel={`查看${club.name}详情`}
      style={styles.club}
      onPress={handlePress}
    >
      <View style={[styles.cover, { backgroundColor: hue }]}>
        {club.coverUrl ? (
          // 封面走原生渐入：网络图加载完成后在 UI 线程渐入，避免列表滑动时突兀弹出
          <FadeInImage
            source={{ uri: club.coverUrl }}
            style={styles.coverImage}
            contentFit="cover"
          />
        ) : (
          <Text style={styles.coverText}>{club.name.slice(0, 1)}</Text>
        )}
        {club.clubTag && (
          <View style={styles.tag}>
            {tagGradient}
            <Text numberOfLines={1} style={styles.tagText}>
              {club.clubTag}
            </Text>
          </View>
        )}
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          {club.isSelfOperated && <Text style={styles.self}>自营</Text>}
          <Text numberOfLines={1} style={styles.name}>
            {club.name}
          </Text>
        </View>
        <Text numberOfLines={2} style={styles.desc}>
          {club.description}
        </Text>
        <View style={styles.metaRow}>
          <View style={styles.meta}>
            <Image source={icons.user} style={styles.metaIcon} />
            <Text numberOfLines={1} style={styles.metaText}>
              {club.memberCount}人
            </Text>
          </View>
          <View style={styles.meta}>
            <Image source={icons.id} style={styles.metaIcon} />
            <Text numberOfLines={1} style={styles.metaText}>
              {club.clubCode}
            </Text>
          </View>
        </View>
        {shownGames.length > 0 ? (
          <View style={styles.gamesRow}>
            <Text style={styles.gamesLabel}>在玩</Text>
            <View style={[styles.gameIcons, { width: gamesLayout.totalWidth }]}>
              {shownGames.map((game, index) => (
                <FadeInImage
                  key={`${game.iconUrl}-${index}`}
                  source={{ uri: game.iconUrl }}
                  style={[styles.gameIcon, { left: index * gamesLayout.step }]}
                  contentFit="cover"
                />
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  // 首页双列卡片：封面在上、信息在下，外层间距由列表单元承担。
  club: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    overflow: "hidden",
  },
  // 4:3 能完整呈现横版俱乐部封面，也让双列首屏保留足够的信息密度。
  cover: {
    width: "100%",
    aspectRatio: 4 / 3,
    alignItems: "center",
    justifyContent: "center",
  },
  coverText: {
    color: "rgba(255,255,255,.78)",
    fontSize: 34,
    fontWeight: "800",
  },
  coverImage: { width: "100%", height: "100%" },
  // 设计稿 L1 Tag/Emphasis：58x16，字 10/600/12，左上圆角 8、右下圆角 6，
  // 渐变左→右 #FF8C6C → #F92E7F 叠加在底色 #FF4754 上（底色兼作渐变加载前的兜底）
  tag: {
    position: "absolute",
    top: 0,
    left: 0,
    maxWidth: "100%",
    height: 16,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: 8,
    borderBottomRightRadius: 6,
    overflow: "hidden",
    backgroundColor: "#FF4754",
  },
  tagText: {
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 12,
    includeFontPadding: false,
    color: colors.surface,
  },
  body: {
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 24,
  },
  // 设计稿 L2 Tag/bold：浅粉底 #FFE5EB 红字 #FF42A1，600/10/14，pad 4/1/4/1
  self: {
    color: "#FF42A1",
    backgroundColor: "#FFE5EB",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 14,
    includeFontPadding: false,
  },
  name: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    flexShrink: 1,
  },
  desc: {
    color: "#979799",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  gameIcons: {
    height: 14,
    flexDirection: "row",
  },
  gameIcon: {
    position: "absolute",
    top: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 7,
  },
  meta: {
    minWidth: 0,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  metaText: {
    color: "#7F7F80",
    fontSize: 11,
    lineHeight: 16,
    flexShrink: 1,
  },
  metaIcon: { width: 12, height: 12 },
  gamesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 6,
  },
  gamesLabel: {
    color: "#979799",
    fontSize: 10,
    lineHeight: 14,
  },
});
