import { MotionFocus } from "@/shared/motion/MotionFocus";
import { MotionListItem } from "@/shared/motion/MotionListItem";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { showToast } from "@/shared/ui/app-toast";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/AsyncStates";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import {
    ChevronRight20Regular,
    Mic24Regular,
} from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchCircleChannel, fetchCircleRoomStats } from "./circle.api";
import { CircleFollowButton } from "./CircleFollowButton";

/** 原生频道语音在当前 iOS 基线尚未开放；目录展示与圈内大神入口使用真实数据。 */
export default function CircleLobbyScreen() {
  const { clubId, name } = useLocalSearchParams<{
    clubId: string;
    name?: string;
  }>();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const directory = useQuery({
    queryKey: ["circle-channel", clubId],
    queryFn: ({ signal }) => fetchCircleChannel(clubId, signal),
    enabled: focused && Boolean(clubId),
    staleTime: 30_000,
  });
  const stats = useQuery({
    queryKey: ["circle-room-stats", clubId],
    queryFn: ({ signal }) => fetchCircleRoomStats(clubId, signal),
    enabled: focused && Boolean(directory.data?.enabled),
    refetchInterval: focused ? 30_000 : false,
  });
  const nodes = directory.data?.nodes ?? [];
  const rooms = nodes
    .filter((node) => node.nodeType === "ROOM")
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const viewExperts = () =>
    router.push({ pathname: "/club/[id]", params: { id: clubId } });
  return (
    <MotionFocus
      active={focused}
      style={[styles.screen, { paddingTop: insets.top }]}
    >
      <StatusBar style="dark" />
      <ScreenHeader title="互动大厅" onBack={() => router.back()} />
      <View style={styles.hero}>
        <View style={styles.heroCopy}>
          <Text style={styles.name}>
            {name || directory.data?.channelName || "游戏圈"}
          </Text>
          <Text style={styles.subtitle}>同一份热爱，找到一起组队的人</Text>
        </View>
        <CircleFollowButton clubId={clubId} />
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={viewExperts}
        style={styles.experts}
      >
        <Text style={styles.expertLabel}>查看圈内大神</Text>
        <ChevronRight20Regular color="#1BA28B" width={18} height={18} />
      </Pressable>
      <Text style={styles.notice}>
        当前 iOS 版本可浏览大厅，频道语音请前往 PC 端体验。
      </Text>
      {directory.isPending ? (
        <LoadingState />
      ) : directory.isError ? (
        <ErrorState message="互动大厅加载失败" onRetry={directory.refetch} />
      ) : (
        <FlatList
          data={directory.data?.enabled ? rooms : []}
          keyExtractor={(node) => String(node.id)}
          contentContainerStyle={{
            padding: 16,
            paddingBottom: insets.bottom + 24,
            flexGrow: 1,
          }}
          refreshControl={
            <RefreshControl
              refreshing={focused && directory.isRefetching}
              onRefresh={() =>
                Promise.all([directory.refetch(), stats.refetch()])
              }
              tintColor="#23BCA6"
            />
          }
          ListEmptyComponent={
            <EmptyState
              message={
                directory.data?.enabled
                  ? "大厅暂时没有开放的房间"
                  : "这个圈子暂未开启互动大厅"
              }
              actionLabel="查看圈内大神"
              onAction={viewExperts}
            />
          }
          renderItem={({ item, index }) => {
            const count = stats.data?.rooms.find(
              (room) =>
                String(room.roomId) === String(item.roomId ?? item.room?.id),
            )?.onlineCount;
            const group = nodes.find(
              (node) => String(node.id) === String(item.parentId),
            );
            return (
              <MotionListItem index={index}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.nodeName}，查看房间说明`}
                  onPress={() =>
                    showToast(
                      "当前 iOS 版本暂未开放频道语音，请前往 PC 端加入该房间",
                    )
                  }
                  style={styles.room}
                >
                  <View style={styles.mic}>
                    <Mic24Regular color="#27B79E" width={25} height={25} />
                  </View>
                  <View style={styles.roomCopy}>
                    <Text style={styles.roomName}>
                      {item.nodeName || item.room?.roomName || "互动房间"}
                    </Text>
                    <Text style={styles.roomMeta}>
                      {group?.nodeName || "游戏互动"}
                      {count != null ? ` · ${count}人在线` : ""}
                      {item.room?.accessType === "PASSWORD" ? " · 密码房" : ""}
                    </Text>
                  </View>
                  <Text style={styles.roomHint}>PC端进入</Text>
                </Pressable>
              </MotionListItem>
            );
          }}
        />
      )}
    </MotionFocus>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F7F9" },
  hero: {
    flexDirection: "row",
    alignItems: "center",
    padding: 18,
    backgroundColor: "#E6F8F2",
  },
  heroCopy: { flex: 1 },
  name: { fontSize: 20, fontWeight: "700", color: "#2D4240" },
  subtitle: { color: "#7E9993", fontSize: 11, marginTop: 7 },
  experts: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFF",
    padding: 16,
  },
  expertLabel: { fontSize: 14, color: "#1BA28B", fontWeight: "600" },
  notice: {
    fontSize: 11,
    color: "#9A8D70",
    backgroundColor: "#FFF8E8",
    padding: 12,
  },
  room: {
    backgroundColor: "#FFF",
    borderRadius: 12,
    padding: 15,
    marginBottom: 10,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  mic: {
    backgroundColor: "#EAF9F4",
    width: 46,
    height: 46,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  roomCopy: { flex: 1 },
  roomName: { color: "#303747", fontSize: 14, fontWeight: "600" },
  roomMeta: { color: "#A0A6B1", fontSize: 11, marginTop: 6 },
  roomHint: { color: "#A3A9B3", fontSize: 10 },
});
