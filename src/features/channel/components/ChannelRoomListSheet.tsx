import { ChevronDown16Regular, Dismiss24Regular, Person12Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomSheet } from "@/shared/ui/BottomSheet";

import { channelRoomApi, type ClubChannelNode, type ChannelRoom } from "../api/channel.api";
import { useClubChannelDirectory } from "../hooks/use-club-channel";

type DirectoryGroup = ClubChannelNode & { rooms: ClubChannelNode[] };

type ListRow =
  | { key: string; kind: "group"; group: DirectoryGroup }
  | { key: string; kind: "room"; group: DirectoryGroup; node: ClubChannelNode };

/** 公开/密码打标配色，对齐设计稿 L2 Tag/bold（公开绿 / 密码橙） */
const ACCESS_TAGS = {
  PUBLIC: { label: "公开", bg: "#E6FAEF", text: "#2FC273" },
  PASSWORD: { label: "密码", bg: "#FFF4EB", text: "#FF943D" },
} as const;

/** 目录两层节点拉平成分组：GROUP 按 sort 排序、房间挂父级并按 sort 排序、空分组过滤（对齐 PC 端 ChannelRoomDirectory） */
function buildGroups(nodes: ClubChannelNode[]): DirectoryGroup[] {
  return nodes
    .filter((node) => node.nodeType === "GROUP")
    .slice()
    .sort((a, b) => a.sort - b.sort)
    .map((group) => ({
      ...group,
      rooms: nodes
        .filter((node) => node.nodeType === "ROOM" && node.parentId === group.id && node.room)
        .slice()
        .sort((a, b) => a.sort - b.sort),
    }))
    .filter((group) => group.rooms.length > 0);
}

type Props = {
  visible: boolean;
  clubId?: string;
  /** 当前所在房间 id：点本房不触发切房 */
  currentRoomId?: string;
  /** 点击房间回调：切房与关弹层由调用方处理 */
  onEnterRoom: (room: ChannelRoom) => void;
  onClose: () => void;
  /** 退场动画结束回调：点房间后要先挂确认/输密弹窗，等列表完全收场再挂（iOS 无法叠加原生 Modal） */
  onExited?: () => void;
};

/** 频道大厅「房间列表」底部弹层（对齐设计稿 3308:141343：分组折叠 + 公开/密码打标 + 人数） */
export function ChannelRoomListSheet({ visible, clubId, currentRoomId, onEnterRoom, onClose, onExited }: Props) {
  const insets = useSafeAreaInsets();
  // 仅弹层可见时拉取目录；与俱乐部页共用缓存（queryKey 一致，30s 内复用）
  const directoryQuery = useClubChannelDirectory(visible ? clubId : undefined);
  // 人数对齐 PC 端 useChannelStats：公开接口 20s 轮询，仅弹层可见时拉取，失败保留上次展示
  const statsQuery = useQuery({
    queryKey: ["channel", "room-stats", clubId],
    queryFn: () => channelRoomApi.stats(clubId as string),
    enabled: visible && Boolean(clubId),
    refetchInterval: visible ? 20_000 : false,
    staleTime: 15_000,
  });
  // 折叠集合：不在集合内即展开（目录首次加载默认全展开，对齐 PC 端 initialized 逻辑）
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const groups = buildGroups(directoryQuery.data?.nodes ?? []);
  const countByRoom = new Map(
    (statsQuery.data?.rooms ?? []).map((item) => [String(item.roomId), item.onlineCount]),
  );
  const rows: ListRow[] = groups.flatMap((group) => [
    { key: `group-${group.id}`, kind: "group" as const, group },
    ...group.rooms
      .filter((node) => !collapsed.has(group.id))
      .map((node) => ({ key: node.id, kind: "room" as const, group, node })),
  ]);

  function toggleGroup(groupId: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  function pressRoom(node: ClubChannelNode) {
    const room = node.room;
    if (!room) {
      return;
    }
    if (currentRoomId && String(currentRoomId) === node.roomId) {
      // 已在目标房，仅收起弹层
      onClose();
      return;
    }
    onEnterRoom(room);
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} onExited={onExited} contentStyle={styles.sheet} backdropStyle={styles.backdrop}>
      <View style={[styles.container, { paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>房间列表</Text>
          <Pressable accessibilityLabel="关闭房间列表" onPress={onClose} style={styles.close} hitSlop={8}>
            <Dismiss24Regular color="#0D0D0F" />
          </Pressable>
        </View>
        {directoryQuery.isPending ? (
          <View style={styles.state}><ActivityIndicator /></View>
        ) : directoryQuery.error ? (
          <Text style={styles.stateText}>频道信息加载失败，请稍后重试</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.stateText}>频道暂无房间</Text>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(item) => item.key}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              if (item.kind === "group") {
                const folded = collapsed.has(item.group.id);
                return (
                  <Pressable
                    accessibilityLabel={`折叠分组 ${item.group.nodeName}`}
                    accessibilityState={{ expanded: !folded }}
                    onPress={() => toggleGroup(item.group.id)}
                    style={styles.groupHeader}
                  >
                    <Text style={styles.groupName}>{item.group.nodeName}</Text>
                    <ChevronDown16Regular color="#656566" style={folded ? styles.chevronFolded : undefined} />
                  </Pressable>
                );
              }
              const room = item.node.room;
              if (!room) {
                return null;
              }
              const tag = room.accessType === "PASSWORD" ? ACCESS_TAGS.PASSWORD : ACCESS_TAGS.PUBLIC;
              const count = countByRoom.get(String(item.node.roomId)) ?? 0;
              return (
                <Pressable
                  accessibilityLabel={`进入房间 ${item.node.nodeName}`}
                  onPress={() => pressRoom(item.node)}
                  style={styles.card}
                >
                  <Image
                    source={room.backgroundUrl ? { uri: room.backgroundUrl } : null}
                    style={styles.cover}
                    contentFit="cover"
                  />
                  <View style={styles.info}>
                    <View style={styles.titleArea}>
                      <Text numberOfLines={1} style={styles.roomName}>{item.node.nodeName}</Text>
                      <View style={[styles.tag, { backgroundColor: tag.bg }]}>
                        <Text style={[styles.tagText, { color: tag.text }]}>{tag.label}</Text>
                      </View>
                    </View>
                    <View style={styles.countRow}>
                      <Person12Regular color="#7F7F80" />
                      <Text style={styles.countText}>{count}人</Text>
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  backdrop: { backgroundColor: "rgba(0,0,0,0.7)" },
  container: { maxHeight: 550 },
  titleRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 16 },
  title: { flex: 1, color: "#0D0D0F", fontSize: 16, lineHeight: 24, fontWeight: "600" },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginRight: -8 },
  list: { flexGrow: 0, flexShrink: 1, backgroundColor: "#F5F6F7" },
  listContent: { paddingBottom: 8 },
  groupHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#fff", marginBottom: 8 },
  groupName: { color: "#656566", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  chevronFolded: { transform: [{ rotate: "-90deg" }] },
  card: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#fff", marginBottom: 8 },
  cover: { width: 48, height: 48, borderRadius: 8, backgroundColor: "#D9D9D9" },
  info: { flex: 1, minWidth: 0, gap: 4 },
  titleArea: { flexDirection: "row", alignItems: "center", gap: 8 },
  roomName: { flex: 1, minWidth: 0, color: "#0A0A0A", fontSize: 16, lineHeight: 24, fontWeight: "500" },
  tag: { borderRadius: 3, paddingHorizontal: 4, paddingVertical: 1 },
  tagText: { fontSize: 10, lineHeight: 14, fontWeight: "600" },
  countRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  countText: { color: "#7F7F80", fontSize: 11, lineHeight: 16 },
  state: { paddingVertical: 48, alignItems: "center" },
  stateText: { color: "#656566", fontSize: 12, lineHeight: 18, textAlign: "center", paddingVertical: 48 },
});
