import type { AvatarFrame } from "@/types/avatar";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import {
  ChevronDown16Regular,
  Dismiss24Regular,
  DismissCircle20Filled,
  Person12Regular,
  Search20Regular,
} from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";

import { channelRoomApi, type ClubChannelNode, type ChannelRoom } from "../api/channel.api";
import { buildChannelGroups, type ChannelDirectoryGroup } from "../channel-directory";
import { useClubChannelDirectory } from "../hooks/use-club-channel";
import { ChannelSheet } from "./ChannelSheet";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
// 被移动成员 ID 图标与单选框：设计稿切图（3322-20886；radio 圆点样式为移动弹框专属，与工单对勾样式区分）
const memberIdIcon = require("../../../../assets/svgs/channel/move-member-id.svg");
const radioOffIcon = require("../../../../assets/svgs/channel/move-radio-off.svg");
const radioOnIcon = require("../../../../assets/svgs/channel/move-radio-on.svg");

/** 被移动成员（成员信息卡「移动」入口带入） */
export type MemberMoveTarget = { userId: string; nickname?: string; avatar?: string; avatarFrame?: AvatarFrame | null };

type Props = {
  visible: boolean;
  clubId?: string;
  /** 发起方所在房间：目录中排除本房，提交时带 roomVersion 做同源校验（对齐 PC 端 expectedFrom*） */
  room?: Pick<ChannelRoom, "id" | "roomVersion"> | null;
  /** 被移动成员；null 时隐藏弹层，退场期间内容保留 */
  member: MemberMoveTarget | null;
  onClose: () => void;
};

/** 公开/密码打标配色，对齐设计稿 L2 Tag/bold（公开绿 / 密码橙） */
const ACCESS_TAGS = {
  PUBLIC: { label: "公开", bg: "#E6FAEF", text: "#2FC273" },
  PASSWORD: { label: "密码", bg: "#FFF4EB", text: "#FF943D" },
} as const;

type MoveRow =
  | { key: string; kind: "group"; group: ChannelDirectoryGroup }
  | { key: string; kind: "room"; node: ClubChannelNode };

/**
 * 移动人员底部弹框（Figma 3322-20886 未选择 / 3324-21839 已选择 / 3329-22353 搜索）。
 * 联盟管理/语音接待在成员信息卡点「移动」后拉起：搜索并单选目标房间，
 * 提交走 PC 端同款 /move/invite 邀请接口，目标成员确认后完成跨房迁移。
 */
export function MemberMoveSheet({ visible, clubId, room, member, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  // 退场/重新打开期间保留最后一次成员内容，避免头像昵称闪空
  const [lastMember, setLastMember] = useState(member);
  if (member && member !== lastMember) {
    setLastMember(member);
  }
  const target = member ?? lastMember;

  // 弹层可见时拉目录与人数；与房间列表弹层共用缓存（queryKey 一致，30s 内复用）
  const directoryQuery = useClubChannelDirectory(visible ? clubId : undefined);
  const statsQuery = useQuery({
    queryKey: ["channel", "room-stats", clubId],
    queryFn: () => channelRoomApi.stats(clubId as string),
    enabled: visible && Boolean(clubId),
    refetchInterval: visible ? 20_000 : false,
    staleTime: 15_000,
  });

  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [searchText, setSearchText] = useState("");
  // 折叠集合：不在集合内即展开（每次打开默认全展开，对齐 PC 端 openMemberMove）
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  // 弹层关闭即复位选择与搜索（对齐 PC 端 openMemberMove/closeMoveDialog 的状态清理）
  useEffect(() => {
    if (visible) {
      return;
    }
    setSelectedRoomId("");
    setSearchText("");
    setCollapsed(new Set());
    setBusy(false);
  }, [visible]);

  // 目标房间目录：排除发起方所在房间后按组组织
  const currentRoomId = room?.id != null ? String(room.id) : "";
  const groups = buildChannelGroups(directoryQuery.data?.nodes ?? [], currentRoomId || undefined);
  // 搜索按房间名/房间 id 过滤（trim + 大小写不敏感，对齐 PC 端 moveGroups）
  const query = searchText.trim().toLocaleLowerCase();
  const searching = query.length > 0;
  const countByRoom = new Map(
    (statsQuery.data?.rooms ?? []).map((item) => [String(item.roomId), item.onlineCount]),
  );

  const visibleGroups = searching
    ? groups
        .map((group) => ({
          ...group,
          rooms: group.rooms.filter(
            (node) =>
              node.nodeName.toLocaleLowerCase().includes(query) ||
              String(node.roomId ?? "").includes(query),
          ),
        }))
        .filter((group) => group.rooms.length > 0)
    : groups;
  const rows: MoveRow[] = visibleGroups.flatMap((group) => [
    { key: `group-${group.id}`, kind: "group" as const, group },
    // 搜索态强制展开全部匹配结果（对齐 PC 端 v-show 的搜索短路）
    ...group.rooms
      .filter((node) => {
        if (searching) {
          return true;
        }
        return !collapsed.has(group.id);
      })
      .map((node) => ({ key: node.id, kind: "room" as const, node })),
  ]);

  function toggleGroup(groupId: string) {
    if (searching) {
      // 搜索态列表本身即过滤结果，分组折叠无意义（对齐 PC 端 toggleMoveGroup）
      return;
    }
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

  function selectRoom(node: ClubChannelNode) {
    if (busy) {
      return;
    }
    setSelectedRoomId(String(node.roomId ?? ""));
  }

  function clearSearch() {
    setSearchText("");
  }

  function changeSearch(value: string) {
    setSearchText(value);
  }

  function submitMove() {
    const fromRoomId = room?.id != null ? String(room.id) : "";
    const fromRoomVersion = room?.roomVersion;
    if (busy || !selectedRoomId || !token || !fromRoomId || fromRoomVersion == null || !target) {
      return;
    }
    setBusy(true);
    channelRoomApi
      .inviteMove(fromRoomId, fromRoomVersion, token, selectedRoomId, target.userId)
      .then(() => {
        showToast("邀请已发送，等待对方确认");
        onClose();
      })
      .catch((cause: unknown) => {
        showToast(cause instanceof Error ? cause.message : "发送移动邀请失败，请重试");
      })
      .finally(() => {
        setBusy(false);
      });
  }

  const emptyText = searching ? "未找到相关房间" : "当前频道没有其他房间";
  // 未选择目标房间或提交中：移动按钮置灰不可点（对齐设计稿 Brand-06-disable 禁用态）
  const canSubmit = Boolean(selectedRoomId) && !busy;

  return (
    <ChannelSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.sheet}
      backdropStyle={styles.backdrop}
      footer={(
        // 底部操作区常驻并贴着面板底部（未选择房间时移动按钮置灰不可点，对齐设计稿 3308-143932 禁用态），
        // 按钮下方留 insets.bottom + 16
        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="取消移动" onPress={onClose} style={styles.cancelButton}>
            <Text style={styles.cancelText}>取消</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="确认移动"
            accessibilityState={{ disabled: !canSubmit }}
            disabled={!canSubmit}
            onPress={submitMove}
            style={[styles.confirmButton, !canSubmit && styles.confirmDisabled]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>移动</Text>}
          </Pressable>
        </View>
      )}
    >
      {/* 撑满底部操作区之上的空间：房间不足时从顶部排布（中间留白），超出时由房间列表收缩滚动 */}
      <View style={styles.container}>
        {/* 标题行（actionsheet title：高 56 padding 16，右上关闭） */}
        <View style={styles.titleRow}>
          <Text style={styles.title}>移动人员</Text>
          <Pressable accessibilityLabel="关闭移动人员" onPress={onClose} style={styles.close} hitSlop={8}>
            <Dismiss24Regular color="#0D0D0F" />
          </Pressable>
        </View>
        {/* 被移动成员信息行：头像 42 + 昵称/ID */}
        <View style={styles.memberRow}>
          <UserAvatar userId={target?.userId} frame={target?.avatarFrame} source={target?.avatar ? { uri: target.avatar } : defaultAvatar} size={42} imageStyle={styles.avatar} />
          <View style={styles.memberInfo}>
            <Text numberOfLines={1} style={styles.memberName}>{target?.nickname || `用户${target?.userId ?? ""}`}</Text>
            <View style={styles.memberIdRow}>
              <Image source={memberIdIcon} style={styles.memberIdIcon} contentFit="contain" />
              <Text numberOfLines={1} style={styles.memberIdText}>{target?.userId ?? ""}</Text>
            </View>
          </View>
        </View>
        {/* 搜索栏：房间名/id 实时过滤 */}
        <View style={styles.searchBar}>
          <View style={styles.searchBox}>
            <Search20Regular color="#CCCCCC" />
            <TextInput
              style={styles.searchInput}
              value={searchText}
              onChangeText={changeSearch}
              placeholder="输入房间名"
              placeholderTextColor="#CCCCCC"
              selectionColor="#FE1F4C"
              returnKeyType="search"
              accessibilityLabel="搜索目标房间"
            />
            {searchText.length > 0 ? (
              <Pressable accessibilityLabel="清空搜索" onPress={clearSearch} style={styles.searchClear} hitSlop={6}>
                <DismissCircle20Filled color="#E01B28" width={18} height={18} />
              </Pressable>
            ) : null}
          </View>
        </View>
        {/* 目标房间列表：分组折叠 + 公开/密码打标 + 人数 + 单选 */}
        {directoryQuery.isPending ? (
          <View style={styles.state}><ActivityIndicator /></View>
        ) : directoryQuery.error ? (
          <Text style={styles.stateText}>频道信息加载失败，请稍后重试</Text>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(item) => item.key}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<Text style={styles.stateText}>{emptyText}</Text>}
            renderItem={({ item }) => {
              if (item.kind === "group") {
                const folded = !searching && collapsed.has(item.group.id);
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
              const roomInfo = item.node.room;
              if (!roomInfo) {
                return null;
              }
              const tag = roomInfo.accessType === "PASSWORD" ? ACCESS_TAGS.PASSWORD : ACCESS_TAGS.PUBLIC;
              const count = countByRoom.get(String(item.node.roomId)) ?? 0;
              const selected = selectedRoomId === String(item.node.roomId);
              return (
                <Pressable
                  accessibilityLabel={`选择房间 ${item.node.nodeName}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => selectRoom(item.node)}
                  style={styles.card}
                >
                  <View style={styles.cardMain}>
                    <Image
                      source={roomInfo.backgroundUrl ? { uri: roomInfo.backgroundUrl } : null}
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
                  </View>
                  <Image source={selected ? radioOnIcon : radioOffIcon} style={styles.radio} contentFit="contain" />
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </ChannelSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  backdrop: { backgroundColor: "rgba(0,0,0,0.7)" },
  container: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", height: 56, paddingHorizontal: 16 },
  title: { flex: 1, color: "#0D0D0F", fontSize: 16, lineHeight: 24, fontWeight: "600" },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginRight: -8 },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#F2F2F2" },
  memberInfo: { flex: 1, minWidth: 0, gap: 2 },
  memberName: { color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  memberIdRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  memberIdIcon: { width: 16, height: 16 },
  memberIdText: { color: "#979799", fontSize: 12, lineHeight: 18 },
  searchBar: { paddingHorizontal: 16, paddingVertical: 8 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "#F7F7F7",
  },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 0, color: "#0A0A0A", fontSize: 14, lineHeight: 22 },
  searchClear: { width: 18, height: 18, alignItems: "center", justifyContent: "center" },
  list: { flexGrow: 0, flexShrink: 1, backgroundColor: "#F5F6F7" },
  listContent: { paddingBottom: 8 },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#fff",
    marginBottom: 8,
  },
  groupName: { color: "#656566", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  chevronFolded: { transform: [{ rotate: "-90deg" }] },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#fff",
    marginBottom: 8,
  },
  cardMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  cover: { width: 48, height: 48, borderRadius: 8, backgroundColor: "#D9D9D9" },
  info: { flex: 1, minWidth: 0, gap: 4 },
  titleArea: { flexDirection: "row", alignItems: "center", gap: 4 },
  roomName: { flexShrink: 1, minWidth: 0, color: "#0A0A0A", fontSize: 16, lineHeight: 24, fontWeight: "500" },
  tag: { borderRadius: 3, paddingHorizontal: 4, paddingVertical: 1 },
  tagText: { fontSize: 10, lineHeight: 14, fontWeight: "600" },
  countRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  countText: { color: "#7F7F80", fontSize: 11, lineHeight: 16 },
  radio: { width: 20, height: 20 },
  state: { paddingVertical: 48, alignItems: "center", backgroundColor: "#F5F6F7" },
  stateText: { color: "#656566", fontSize: 12, lineHeight: 18, textAlign: "center", paddingVertical: 48 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  cancelButton: {
    flex: 1,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E9E9EB",
    backgroundColor: "#FFFFFF",
  },
  cancelText: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  confirmButton: {
    flex: 1,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "#FE1F4C",
  },
  confirmDisabled: { backgroundColor: "#FF708D" },
  confirmText: { color: "#FFFFFF", fontSize: 14, lineHeight: 22, fontWeight: "500" },
});
