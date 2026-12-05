import { MessageShortcuts } from "@/features/message/components/MessageOverview";
import { useMessageStore } from "@/features/message/message-store";
import type { MessageListItemModel } from "@/features/message/message.types";
import MessageScreen from "@/features/message/screens/MessageScreen";
import {
    getSystemConversationTitle,
    normalizeSystemConversationId,
} from "@/features/message/system-conversations";
import { fetchProfileGameDetail } from "@/features/mine/api/profile.api";
import { MotionFocus } from "@/shared/motion/MotionFocus";
import { MotionListItem } from "@/shared/motion/MotionListItem";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/AsyncStates";
import { FadeInImage } from "@/shared/ui/FadeInImage";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { useAuthStore } from "@esports/auth";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleTabs, ui } from "./circle-ui";
import {
    fetchFollowedCircles,
    fetchFollowedExperts,
    type CircleFriend,
} from "./circle.api";
import { CircleCard } from "./CircleCard";

const TABS = [
  { key: "experts", label: "关注大神" },
  { key: "circles", label: "关注圈子" },
] as const;

function FriendRow({ item, active }: { item: CircleFriend; active: boolean }) {
  const { user, profile } = item;
  const game = profile.games[0];
  const skill = useQuery({
    queryKey: [
      "circle-expert-skills",
      user.userId,
      profile.clubId,
      game?.gameId,
    ],
    queryFn: ({ signal }) =>
      fetchProfileGameDetail(
        {
          userId: user.userId,
          clubId: String(profile.clubId),
          gameId: String(game!.gameId),
        },
        signal,
      ),
    enabled: active && Boolean(profile.clubId && game),
    staleTime: 60_000,
  });
  const prices =
    skill.data?.skillCards
      .map((card) => card.price)
      .filter((price) => Number.isFinite(price) && price >= 0) ?? [];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`查看已关注大神${user.nickname}`}
      onPress={() =>
        router.push({
          pathname: "/profile",
          params: {
            userId: user.userId,
            ...(profile.clubId ? { clubId: String(profile.clubId) } : {}),
          },
        })
      }
      style={styles.friend}
    >
      <View>
        <FadeInImage
          source={
            user.avatar
              ? { uri: user.avatar }
              : require("../../../assets/images/icon.png")
          }
          style={styles.avatar}
          contentFit="cover"
        />
        {profile.onlineStatus === 1 ? <View style={styles.online} /> : null}
      </View>
      <View style={styles.friendBody}>
        <View style={styles.nameRow}>
          <Text numberOfLines={1} style={styles.name}>
            {user.nickname}
          </Text>
          {profile.tagName ? (
            <View
              style={[
                styles.tag,
                { backgroundColor: profile.tagColor || "#9270CE" },
              ]}
            >
              <Text numberOfLines={1} style={styles.tagText}>
                {profile.tagName}
              </Text>
            </View>
          ) : null}
          {user.gender === 1 || user.gender === 2 ? (
            <Image
              source={
                user.gender === 1
                  ? require("../../../assets/svgs/gender-male.svg")
                  : require("../../../assets/svgs/gender-female.svg")
              }
              style={styles.sex}
            />
          ) : null}
        </View>
        <View style={styles.bottom}>
          <View style={styles.games}>
            {profile.games
              .slice(0, 3)
              .map((item) =>
                item.iconUrl ? (
                  <Image
                    key={item.gameId}
                    source={{ uri: item.iconUrl }}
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
    </Pressable>
  );
}

function Notifications() {
  const conversations = useMessageStore((state) => state.conversations);
  const shortcuts = useMemo<
    readonly [MessageListItemModel, MessageListItemModel]
  >(() => {
    const shortcut = (
      rawId: string,
      title: string,
      avatar: number,
    ): MessageListItemModel => {
      const id = normalizeSystemConversationId(rawId);
      const conversation = conversations.find(
        (item) => normalizeSystemConversationId(item.id) === id,
      );
      return {
        id,
        title,
        avatar,
        kind: "conversation",
        preview: conversation?.preview || "暂无新消息",
        time: conversation?.time || "",
        unreadCount: conversation?.unreadCount || 0,
      };
    };
    return [
      shortcut(
        "50000000",
        "系统通知",
        require("../../../assets/svgs/message-system-notice.svg"),
      ),
      shortcut(
        "50000002",
        "订单助手",
        require("../../../assets/svgs/order-assistant.svg"),
      ),
    ];
  }, [conversations]);
  return (
    <View style={styles.notifications}>
      <MessageShortcuts
        shortcuts={shortcuts}
        onShortcutPress={(item) =>
          router.push({
            pathname: "/chat/[id]",
            params: { id: item.id, title: getSystemConversationTitle(item.id) },
          })
        }
      />
    </View>
  );
}

export default function CircleFriendsScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((state) => state.user?.id);
  const token = useAuthStore((state) => state.accessToken);
  const [section, setSection] = useState<"friends" | "messages">("friends");
  const [tab, setTab] = useState<"experts" | "circles">("experts");
  const experts = useInfiniteQuery({
    queryKey: ["user-follow-page", "circle-experts", userId],
    queryFn: ({ pageParam, signal }) =>
      fetchFollowedExperts(String(userId), token!, pageParam, signal),
    enabled:
      focused &&
      section === "friends" &&
      tab === "experts" &&
      Boolean(token && userId),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.nextPage : undefined),
    staleTime: 0,
  });
  const circles = useInfiniteQuery({
    queryKey: ["circle-follow-page", userId],
    queryFn: ({ pageParam, signal }) =>
      fetchFollowedCircles(token!, pageParam, signal),
    enabled:
      focused &&
      section === "friends" &&
      tab === "circles" &&
      Boolean(token && userId),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.nextPage : undefined),
    staleTime: 0,
  });
  const expertItems = experts.data?.pages.flatMap((page) => page.items) ?? [];
  const circleItems = circles.data?.pages.flatMap((page) => page.items) ?? [];
  const expertEmpty = experts.isPending ? (
    <LoadingState />
  ) : experts.isError ? (
    <ErrorState message="关注大神加载失败" onRetry={experts.refetch} />
  ) : (
    <EmptyState
      message={
        experts.hasNextPage ? "这一页还没有已认证大神" : "还没有关注的大神"
      }
      hint="关注喜欢的大神，下次组队更方便"
      actionLabel={experts.hasNextPage ? "继续查看" : "去发现大神"}
      onAction={
        experts.hasNextPage
          ? () => {
              if (!experts.isFetching) {
                experts.fetchNextPage();
              }
            }
          : () => router.navigate("/(tabs)")
      }
    />
  );
  return (
    <View style={[ui.screen, { paddingTop: insets.top }]}>
      {focused ? <StatusBar style="dark" /> : null}
      <Notifications />
      <View style={styles.header}>
        <CircleTabs
          items={[
            { key: "friends", label: "好友圈" },
            { key: "messages", label: "聊天" },
          ]}
          value={section}
          onChange={setSection}
        />
      </View>
      {section === "friends" ? (
        <CircleTabs compact items={TABS} value={tab} onChange={setTab} />
      ) : null}
      <MotionFocus
        active={focused}
        transitionKey={`${section}:${tab}`}
        style={ui.content}
      >
        {section === "messages" ? (
          <MessageScreen embedded showShortcuts={false} />
        ) : tab === "experts" ? (
          <FlatList
            key="experts"
            data={expertItems}
            keyExtractor={(item) => item.user.userId}
            renderItem={({ item, index }) => (
              <MotionListItem index={index}>
                <FriendRow item={item} active={focused} />
              </MotionListItem>
            )}
            ListEmptyComponent={expertEmpty}
            contentContainerStyle={[
              ui.listContent,
              { paddingBottom: 100 + insets.bottom },
            ]}
            refreshControl={
              <RefreshControl
                tintColor="#FF315A"
                refreshing={
                  focused && experts.isRefetching && !experts.isFetchingNextPage
                }
                onRefresh={experts.refetch}
              />
            }
            onEndReached={() => {
              if (experts.hasNextPage && !experts.isFetching) {
                experts.fetchNextPage();
              }
            }}
            onEndReachedThreshold={0.4}
            ListFooterComponent={
              expertItems.length ? (
                <PaginationFooter
                  loading={experts.isFetchingNextPage}
                  hasMore={experts.hasNextPage}
                  failed={experts.isFetchNextPageError}
                  onRetry={experts.fetchNextPage}
                />
              ) : null
            }
          />
        ) : (
          <FlatList
            key="circles"
            numColumns={2}
            data={circleItems}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) => (
              <MotionListItem index={index} style={ui.listCell}>
                <CircleCard club={item} active={focused} />
              </MotionListItem>
            )}
            contentContainerStyle={[
              ui.listContent,
              { paddingBottom: 100 + insets.bottom },
            ]}
            ListEmptyComponent={
              circles.isPending ? (
                <LoadingState />
              ) : circles.isError ? (
                <ErrorState
                  message="关注圈子加载失败"
                  onRetry={circles.refetch}
                />
              ) : (
                <EmptyState
                  message="还没有关注的圈子"
                  hint="加入喜欢的游戏圈，找到一起玩的伙伴"
                  actionLabel="去扩圈"
                  onAction={() => router.navigate("/(tabs)/discover")}
                />
              )
            }
            refreshControl={
              <RefreshControl
                tintColor="#FF315A"
                refreshing={
                  focused && circles.isRefetching && !circles.isFetchingNextPage
                }
                onRefresh={circles.refetch}
              />
            }
            onEndReached={() => {
              if (circles.hasNextPage && !circles.isFetching) {
                circles.fetchNextPage();
              }
            }}
            onEndReachedThreshold={0.4}
            ListFooterComponent={
              circleItems.length ? (
                <PaginationFooter
                  loading={circles.isFetchingNextPage}
                  hasMore={circles.hasNextPage}
                  failed={circles.isFetchNextPageError}
                  onRetry={circles.fetchNextPage}
                />
              ) : null
            }
          />
        )}
      </MotionFocus>
    </View>
  );
}
const styles = StyleSheet.create({
  header: { height: 54, justifyContent: "center" },
  notifications: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  friend: {
    flexDirection: "row",
    gap: 11,
    backgroundColor: "#FFF",
    marginHorizontal: 4,
    marginTop: 8,
    borderRadius: 14,
    padding: 13,
    alignItems: "center",
  },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  online: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#27C99C",
    borderWidth: 2,
    borderColor: "#FFF",
    position: "absolute",
    bottom: 0,
    right: 1,
  },
  friendBody: { flex: 1, gap: 9 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  name: { fontSize: 13, fontWeight: "600", color: "#343744", flexShrink: 1 },
  tag: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    maxWidth: 80,
  },
  tagText: { fontSize: 9, color: "#FFF" },
  sex: { width: 12, height: 12 },
  bottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  games: { flexDirection: "row", gap: 4 },
  game: { width: 21, height: 21, borderRadius: 4 },
  price: { fontSize: 13, fontWeight: "600", color: "#FF4168" },
  unit: { fontSize: 10, fontWeight: "400", color: "#A1A3AD" },
});
