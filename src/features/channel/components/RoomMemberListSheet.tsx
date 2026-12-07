import type { AvatarFrame } from "@/types/avatar";
import { UserNickname } from "@/features/auth/UserNickname";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { Dismiss24Regular, ChevronRight16Regular } from "@fluentui/react-native-icons";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getMemberAge } from "@/features/voice-room/member-profile";

import { channelRoomApi } from "../api/channel.api";
import { ROLE_TAG_COLORS } from "../channel-member-roles";
import { ChannelSheet } from "./ChannelSheet";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const femaleIcon = require("../../../../assets/svgs/gender-female.svg");
const maleIcon = require("../../../../assets/svgs/gender-male.svg");

type Member = { userId: string; nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null; roleName?: string; roleCode?: string; roleWeight: number };

type Props = {
  visible: boolean;
  roomId?: string;
  /** 在房人数（房间统计口径），标题展示优先用它 */
  onlineCount: number | null;
  members: Member[];
  /** 行点击：交由父级关闭弹层后弹成员信息卡（iOS 无法叠加两个原生 Modal） */
  onMemberPress?: (member: { userId: string; nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null }) => void;
  /** 弹层退场动画结束后的回调：父级在此时挂下一个弹窗 */
  onExited?: () => void;
  onClose: () => void;
};

/** 频道大厅「在房人员」底部弹层（对齐设计稿 3141:154585：白色面板 + 标题 + 成员列表） */
export function RoomMemberListSheet({ visible, roomId, onlineCount, members, onMemberPress, onExited, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const viewerId = useAuthStore((state) => state.user?.id);
  const token = useAuthStore((state) => state.accessToken);
  // 弹层打开时拉取成员快照：仅取 sex/birth 补充性别与年龄展示，名单本身仍以父级传入的 members 为准
  const snapshotQuery = useQuery({
    queryKey: ["channel", "room-members", roomId],
    queryFn: ({ signal }) => channelRoomApi.members(String(roomId), token as string),
    enabled: visible && Boolean(roomId) && Boolean(token),
    staleTime: 30_000,
  });

  const sexes = new Map((snapshotQuery.data ?? []).map((item) => [String(item.userId), item.sex]));
  const births = new Map((snapshotQuery.data ?? []).map((item) => [String(item.userId), item.birth]));
  const badgeMap = new Map((snapshotQuery.data ?? []).map((item) => [String(item.userId), item.appearance?.badges]));
  // 排序：自己置顶，其余按岗位权重降序（无岗位在后），与 PC 端一致
  const rows = [...members].sort((a, b) => {
    const selfFirst = (String(a.userId) === String(viewerId) ? 1 : 0) - (String(b.userId) === String(viewerId) ? 1 : 0);
    if (selfFirst !== 0) {
      return -selfFirst;
    }
    return b.roleWeight - a.roleWeight;
  });
  const titleCount = onlineCount ?? members.length;

  return (
    <ChannelSheet visible={visible} onClose={onClose} onExited={onExited} contentStyle={styles.sheet} backdropStyle={styles.backdrop}>
      <View style={[styles.container, { paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>在房人员 {titleCount}</Text>
          <Pressable accessibilityLabel="关闭在房人员" onPress={onClose} style={styles.close} hitSlop={8}>
            <Dismiss24Regular color="#0D0D0F" />
          </Pressable>
        </View>
        <FlatList
          data={rows}
          keyExtractor={(item) => item.userId}
          style={styles.list}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const userId = String(item.userId);
            const sex = sexes.get(userId);
            const age = getMemberAge(births.get(userId) ?? undefined);
            const roleColor = item.roleCode ? ROLE_TAG_COLORS[item.roleCode] : null;
            return (
              <Pressable
                accessibilityLabel={`查看成员 ${item.nickname || item.userId}`}
                onPress={() => {
                  // 行点击不再跳主页：交给父级收起弹层后弹成员信息卡
                  onMemberPress?.({ userId: item.userId, nickname: item.nickname, headImage: item.headImage, avatarFrame: item.avatarFrame });
                }}
                style={styles.row}
              >
                <View style={styles.avatarSlot}>
                  <UserAvatar userId={item.userId} frame={item.avatarFrame} source={item.headImage ? { uri: item.headImage } : defaultAvatar} size={42} style={styles.avatarPosition} imageStyle={styles.avatar} />
                </View>
                <View style={styles.info}>
                  <View style={styles.nameRow}>
                    <UserNickname userId={item.userId} numberOfLines={1} style={styles.nickname}>{item.nickname || `用户${item.userId}`}</UserNickname>
                    {sex === 1 || sex === 2 || age ? (
                      <View style={styles.genderRow}>
                        {sex === 1 || sex === 2 ? <Image source={sex === 2 ? femaleIcon : maleIcon} style={styles.genderIcon} /> : null}
                        {age ? <Text style={[styles.age, sex === 2 && styles.ageFemale]}>{age}</Text> : null}
                      </View>
                    ) : null}
                  </View>
                  <SessionUserBadges userId={item.userId} badges={badgeMap.get(userId)} />
                  {roleColor && item.roleName ? (
                    <View style={[styles.roleTag, { backgroundColor: roleColor.bg }]}>
                      <Text style={[styles.roleText, { color: roleColor.text }]}>{item.roleName}</Text>
                    </View>
                  ) : null}
                </View>
                <ChevronRight16Regular color="#979799" />
              </Pressable>
            );
          }}
        />
      </View>
    </ChannelSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  backdrop: { backgroundColor: "rgba(0,0,0,0.7)" },
  // 撑满固定高度的弹层：成员不足时从顶部排布，超出时由下方列表收缩滚动
  container: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 16 },
  title: { flex: 1, color: "#0D0D0F", fontSize: 16, lineHeight: 24, fontWeight: "600" },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginRight: -8 },
  list: { flexGrow: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#F2F2F2" },
  avatarSlot: { width: 42, height: 42, flexShrink: 0, flexGrow: 0, overflow: "visible" },
  avatarPosition: { position: "absolute", left: 0, top: 0 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  nickname: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "600", flexShrink: 1 },
  genderRow: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 },
  genderIcon: { width: 12, height: 12 },
  age: { color: "#3DA5FF", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  ageFemale: { color: "#FF4D70" },
  roleTag: { alignSelf: "flex-start", borderRadius: 3, paddingHorizontal: 4, paddingVertical: 1 },
  roleText: { fontSize: 10, lineHeight: 14, fontWeight: "600" },
});
