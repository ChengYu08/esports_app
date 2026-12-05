import {
    useHomeClubs,
    useHomeGames,
} from "@/features/home/hooks/use-home-data";
import { MotionFocus } from "@/shared/motion/MotionFocus";
import { MotionListItem } from "@/shared/motion/MotionListItem";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { useAuthStore } from "@esports/auth";
import { Add24Regular } from "@fluentui/react-native-icons";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleGameFilter, CircleHeader, ui } from "./circle-ui";
import { CircleCard } from "./CircleCard";
import { ShakingPanda } from "./ShakingPanda";

export default function ExpandCirclesScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [gameId, setGameId] = useState("");
  const games = useHomeGames(focused);
  const clubs = useHomeClubs("home", { gameId: gameId || undefined }, focused);
  const createCircle = () => {
    const auth = useAuthStore.getState();
    router.push(auth.accessToken && auth.user ? "/club-apply" : "/login");
  };
  return (
    <MotionFocus
      active={focused}
      transitionKey={gameId}
      style={[ui.screen, { paddingTop: insets.top }]}
    >
      {focused ? <StatusBar style="dark" /> : null}
      <CircleHeader
        title="扩圈"
        searchType="club"
        backgroundColor={ui.screen.backgroundColor}
      />
      <FlatList
        numColumns={2}
        data={clubs.data?.pages.flatMap((page) => page.items) ?? []}
        keyExtractor={(club) => club.id}
        renderItem={({ item, index }) => (
          <MotionListItem index={index} style={ui.listCell}>
            <CircleCard club={item} active={focused} />
          </MotionListItem>
        )}
        contentContainerStyle={[
          ui.listContent,
          { paddingBottom: 100 + insets.bottom },
        ]}
        ListHeaderComponent={
          <View style={ui.listHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="创建认证游戏圈"
              onPress={createCircle}
              style={styles.create}
            >
              <View style={styles.createCopy}>
                <Text style={styles.createTitle}>创建认证游戏圈</Text>
                <Text style={styles.createHint}>集结圈内大神，一起组队</Text>
              </View>
              <ShakingPanda active={focused} style={styles.createMascot} />
              <View pointerEvents="none" style={styles.createAction}>
                <Add24Regular width={14} height={14} color="#FFF" />
                <Text style={styles.createActionText}>创建</Text>
              </View>
            </Pressable>
            <Text style={styles.heading}>热门游戏圈子</Text>
            <CircleGameFilter
              games={games.data ?? []}
              value={gameId}
              onChange={setGameId}
            />
          </View>
        }
        refreshControl={
          <RefreshControl
            tintColor="#FF315A"
            refreshing={
              focused && clubs.isRefetching && !clubs.isFetchingNextPage
            }
            onRefresh={() => Promise.all([games.refetch(), clubs.refetch()])}
          />
        }
        onEndReached={() => {
          if (clubs.hasNextPage && !clubs.isFetching) {
            clubs.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          clubs.isPending ? (
            <LoadingState />
          ) : (
            <ListFallbackState
              kind={clubs.isError ? "loadFailed" : "empty"}
              message={
                clubs.isError
                  ? "圈子加载失败，请重试"
                  : "暂时还没有这个游戏的圈子"
              }
              onRetry={clubs.refetch}
            />
          )
        }
        ListFooterComponent={
          clubs.data?.pages[0]?.items.length ? (
            <PaginationFooter
              loading={clubs.isFetchingNextPage}
              hasMore={clubs.hasNextPage}
              failed={clubs.isFetchNextPageError}
              onRetry={clubs.fetchNextPage}
            />
          ) : null
        }
        initialNumToRender={8}
        windowSize={5}
      />
    </MotionFocus>
  );
}
const styles = StyleSheet.create({
  create: {
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 12,
    minHeight: 72,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#F0DED7",
    backgroundColor: "#FBF0EB",
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  createCopy: { flex: 1, gap: 5 },
  createMascot: {
    width: 64,
    height: 48,
    alignSelf: "flex-end",
    marginBottom: -14,
  },
  createTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: "#3D3433",
  },
  createHint: { fontSize: 11, lineHeight: 16, color: "#8B726D" },
  createAction: {
    minHeight: 30,
    paddingHorizontal: 11,
    borderRadius: 8,
    backgroundColor: "#CF2850",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  createActionText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600",
    color: "#FFF",
  },
  heading: {
    marginHorizontal: 16,
    marginTop: 4,
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "700",
    color: "#272A35",
  },
});
