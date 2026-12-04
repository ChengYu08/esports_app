import type { Club } from "@/features/home/api/home.types";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { FadeInImage } from "@/shared/ui/FadeInImage";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { PeopleCommunity24Regular, ChevronRight20Regular } from "@fluentui/react-native-icons";
import { router } from "expo-router";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fetchCircleChannel } from "./circle.api";

export const CircleCard = memo(function CircleCard({
  club,
  active,
}: {
  club: Club;
  active: boolean;
}) {
  const directory = useQuery({
    queryKey: ["circle-channel", club.id],
    queryFn: ({ signal }) => fetchCircleChannel(club.id, signal),
    enabled: active,
    staleTime: 60_000,
    retry: 1,
  });
  const hasLobby = Boolean(directory.data?.enabled);
  const viewExperts = () =>
    router.push({ pathname: "/club/[id]", params: { id: club.id } });
  const enter = () => {
    if (directory.isError) {
      directory.refetch();
      return;
    }
    if (hasLobby) {
      router.push({
        pathname: "/club/circle-lobby",
        params: { clubId: club.id, name: club.name },
      });
    } else {
      viewExperts();
    }
  };
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`查看${club.name}`}
        onPress={viewExperts}
      >
        <View testID="circle-card-cover" style={styles.cover}>
          <FadeInImage
            source={
              club.coverUrl
                ? { uri: club.coverUrl }
                : require("../../../assets/images/icon.png")
            }
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
          <LinearGradient
            pointerEvents="none"
            colors={["transparent", "rgba(23,25,43,0.32)"]}
            style={styles.coverShade}
          />
          <View style={styles.members} accessibilityLabel={`圈子成员 ${club.memberCount}人`}>
            <PeopleCommunity24Regular width={13} height={13} color="#FFF" />
            <Text numberOfLines={1} style={styles.membersText}>{club.memberCount}位圈友</Text>
          </View>
        </View>
        <View style={styles.body}>
          <Text numberOfLines={1} style={styles.name}>
            {club.name}
          </Text>
          <Text numberOfLines={1} style={styles.meta}>圈号 {club.clubCode}</Text>
          <View style={styles.games}>
            {club.games?.length ? (
              <>
                <Text style={styles.gamesLabel}>在玩</Text>
                <View style={styles.gameIcons}>
                  {club.games.slice(0, 3).map((game) =>
                    game.iconUrl ? (
                      <Image
                        key={game.id}
                        source={{ uri: game.iconUrl }}
                        style={styles.game}
                        accessibilityLabel={game.name}
                      />
                    ) : (
                      <View key={game.id} style={styles.gameFallback} accessibilityLabel={game.name || "游戏"}>
                        <Text style={styles.gameInitial}>{(game.name || "游").slice(0, 1)}</Text>
                      </View>
                    ),
                  )}
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          directory.isError
            ? "重试获取大厅"
            : hasLobby
              ? `进入${club.name}互动大厅`
              : `查看${club.name}圈内大神`
        }
        onPress={enter}
        disabled={directory.isPending}
        hitSlop={2}
        style={styles.footer}
      >
        <View style={styles.footerContent}>
          <PeopleCommunity24Regular width={17} height={17} color="#D94369" />
          <Text numberOfLines={1} style={styles.footerText}>
            {directory.isPending
              ? "大厅加载中…"
              : directory.isError
                ? "加载失败，重试"
                : hasLobby
                  ? "进入互动大厅"
                  : "查看圈内大神"}
          </Text>
        </View>
        <ChevronRight20Regular color="#DE8BA1" width={15} height={15} />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFF",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#ECECF2",
    overflow: "hidden",
    flex: 1,
  },
  cover: { width: "100%", aspectRatio: 1.5, backgroundColor: "#ECEEF4", overflow: "hidden" },
  coverShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 46 },
  members: {
    position: "absolute", left: 7, bottom: 7, maxWidth: "90%",
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 7, paddingVertical: 4, borderRadius: 12,
    backgroundColor: "rgba(22,25,41,0.46)",
  },
  membersText: { color: "#FFF", fontSize: 10, lineHeight: 13, fontWeight: "500", flexShrink: 1 },
  body: { paddingHorizontal: 10, paddingTop: 9, paddingBottom: 10, gap: 3 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: "#292C36" },
  meta: { color: "#9398A5", fontSize: 10, lineHeight: 14 },
  games: { flexDirection: "row", alignItems: "center", gap: 6, height: 22, marginTop: 5 },
  gamesLabel: { color: "#858B98", fontSize: 10, lineHeight: 14 },
  gameIcons: { flexDirection: "row", alignItems: "center", gap: 4 },
  game: { width: 22, height: 22, borderRadius: 6 },
  gameFallback: { width: 22, height: 22, borderRadius: 6, backgroundColor: "#F0ECFA", justifyContent: "center", alignItems: "center" },
  gameInitial: { color: "#8A75B5", fontSize: 11, fontWeight: "600" },
  footer: {
    marginHorizontal: 8,
    marginBottom: 8,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: "#FFF1F5",
    paddingHorizontal: 9,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: "auto",
  },
  footerContent: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 },
  footerText: { fontSize: 11, lineHeight: 16, color: "#D94369", fontWeight: "600", flexShrink: 1 },
});
