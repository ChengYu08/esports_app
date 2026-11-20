import { ChevronDown16Regular, Person12Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { channelRoomApi, type ChannelRoom, type ClubChannelNode } from "./api/channel.api";
import { buildChannelGroups } from "./channel-directory";
import { useClubChannelDirectory } from "./hooks/use-club-channel";

const defaultCover = require("../../../assets/images/channel/room-cover-default.svg");
type Row = { kind: "group"; key: string; title: string } | { kind: "room"; key: string; node: ClubChannelNode };

function RoomCover({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const source = url && /^https?:\/\//i.test(url) && url !== failed ? { uri: url } : defaultCover;
  return <Image source={source} style={styles.cover} contentFit="cover" onError={() => { if (url) { setFailed(url); } }} />;
}

/** 俱乐部首页频道目录；进入房间前不加入语音或聊天室。 */
export function ClubRoomList({ clubId, onEnterRoom }: { clubId: string; onEnterRoom: (room: ChannelRoom) => void }) {
  const directory = useClubChannelDirectory(clubId);
  const insets = useSafeAreaInsets();
  const stats = useQuery({ queryKey: ["channel", "room-stats", clubId], queryFn: () => channelRoomApi.stats(clubId), enabled: Boolean(clubId), refetchInterval: 20000, staleTime: 15000 });
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const rows = useMemo<Row[]>(() => buildChannelGroups(directory.data?.nodes ?? []).flatMap((group) => [
    { kind: "group" as const, key: group.id, title: group.nodeName },
    ...(collapsed.has(group.id) ? [] : group.rooms.map((node) => ({ kind: "room" as const, key: node.id, node }))),
  ]), [directory.data, collapsed]);
  const counts = useMemo(() => new Map((stats.data?.rooms ?? []).map((item) => [String(item.roomId), item])), [stats.data]);
  if (directory.isPending) {
    return <View style={styles.state}><ActivityIndicator color="#FE1F4C" /></View>;
  }
  if (directory.isError && !directory.data) {
    return <Pressable style={styles.state} onPress={() => directory.refetch()}><Text style={styles.stateText}>房间列表加载失败，点击重试</Text></Pressable>;
  }
  return <FlatList style={styles.list} contentContainerStyle={{ paddingBottom: insets.bottom + 92 }} data={rows} keyExtractor={(item) => `${item.kind}:${item.key}`} ListEmptyComponent={<View style={styles.state}><Text style={styles.stateText}>暂无房间</Text></View>} renderItem={({ item }) => {
    if (item.kind === "group") {
      const folded = collapsed.has(item.key);
      return <Pressable style={styles.group} accessibilityRole="button" accessibilityState={{ expanded: !folded }} onPress={() => setCollapsed((current) => { const next = new Set(current); if (next.has(item.key)) { next.delete(item.key); } else { next.add(item.key); } return next; })}><Text style={styles.groupText}>{item.title}</Text><ChevronDown16Regular color="#656566" style={folded ? styles.folded : undefined} /></Pressable>;
    }
    const room = item.node.room;
    if (!room) { return null; }
    const locked = room.accessType === "PASSWORD";
    const stat = counts.get(String(item.node.roomId));
    const count = stat && String(stat.roomVersion) === String(room.roomVersion) ? stat.onlineCount : null;
    return <Pressable style={styles.card} accessibilityRole="button" accessibilityLabel={`进入${item.node.nodeName}`} onPress={() => onEnterRoom(room)}>
      <RoomCover url={room.coverUrl} />
      <View style={styles.info}>
        <View style={styles.titleRow}><Text numberOfLines={1} style={styles.title}>{item.node.nodeName}</Text><View style={[styles.tag, locked ? styles.locked : styles.public]}><Text style={[styles.tagText, locked ? styles.lockedText : styles.publicText]}>{locked ? "密码" : "公开"}</Text></View></View>
        {room.notice ? <Text numberOfLines={2} style={styles.notice}>{room.notice}</Text> : null}
        <View style={styles.count}><Person12Regular color="#999999" /><Text style={styles.countText}>{count == null ? "--" : count}人</Text></View>
      </View>
    </Pressable>;
  }} />;
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: "#F5F6F7" },
  state: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  stateText: { color: "#979799", fontSize: 14 },
  group: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingVertical: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 },
  groupText: { color: "#656566", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  folded: { transform: [{ rotate: "-90deg" }] },
  card: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  cover: { width: 72, height: 72, borderRadius: 8, backgroundColor: "#F5F6F7" },
  info: { flex: 1, minWidth: 0, gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flexShrink: 1, minWidth: 0, color: "#0D0D0F", fontSize: 16, lineHeight: 24, fontWeight: "600" },
  tag: { paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3 },
  public: { backgroundColor: "#E6FAEF" }, locked: { backgroundColor: "#FFF4EB" },
  tagText: { fontSize: 10, lineHeight: 14, fontWeight: "600" }, publicText: { color: "#2FC273" }, lockedText: { color: "#FF943D" },
  notice: { color: "#979799", fontSize: 11, lineHeight: 16 },
  count: { flexDirection: "row", alignItems: "center", gap: 4 }, countText: { color: "#999999", fontSize: 11, lineHeight: 16 },
});
