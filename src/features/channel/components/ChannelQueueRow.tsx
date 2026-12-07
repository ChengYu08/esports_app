import type { AvatarFrame } from "@/types/avatar";
import { UserNickname } from "@/features/auth/UserNickname";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { getMemberAge } from "@/features/voice-room/member-profile";
import { fetchProfileDetail } from "@/features/mine/api/profile.api";
import { getDDinProStyle } from "@/shared/theme/typography";

import { ROLE_TAG_COLORS } from "../channel-member-roles";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const femaleIcon = require("../../../../assets/svgs/gender-female.svg");
const maleIcon = require("../../../../assets/svgs/gender-male.svg");

type ChannelQueueRowProps = {
  /** 排队序号（从 1 开始，设计稿 D-DIN 数字样式） */
  rank: number;
  nickname: string;
  userId: string;
  avatar?: string;
  avatarFrame?: AvatarFrame | null;
  /** 成员资料 sex：1 男 / 2 女 */
  sex?: number | null;
  /** 成员生日（yyyy-MM-dd），用于计算展示年龄 */
  birth?: string | null;
  roleName?: string;
  roleCode?: string;
  /** 本人所在行高亮（设计稿 3036-129499：Brand-02 粉底） */
  highlighted?: boolean;
  /** 连麦管理中徽章位于昵称下方。 */
  badgesBelowName?: boolean;
  /** 行右侧内容：管理端为审批按钮组，非待审批为状态文案 */
  children?: ReactNode;
};

/** 频道麦序排队行（设计稿 3231-123713/3036-129499：序号 + 头像 + 昵称性别年龄 + 角色 tag），连麦管理与排队列表共用 */
export function ChannelQueueRow({ rank, nickname, userId, avatar, avatarFrame, sex, birth, roleName, roleCode, highlighted, badgesBelowName = false, children }: ChannelQueueRowProps) {
  const profile = useQuery({
    queryKey: ["channel-queue-member-profile", userId],
    queryFn: ({ signal }) => fetchProfileDetail({ userId }, signal),
    enabled: !birth && /^\d+$/.test(userId),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const age = getMemberAge(birth || profile.data?.birth || undefined);
  const roleColor = roleCode ? ROLE_TAG_COLORS[roleCode] : undefined;
  return (
    <View style={[styles.row, highlighted ? styles.highlighted : null]}>
      <View style={styles.rankBox}><Text style={styles.rank}>{rank}</Text></View>
      <View style={styles.avatarSlot}>
        <UserAvatar userId={userId} frame={profile.data?.appearance?.avatarFrame !== undefined ? profile.data.appearance.avatarFrame : avatarFrame} source={avatar ? { uri: avatar } : defaultAvatar} size={42} style={styles.avatarPosition} imageStyle={styles.avatar} />
      </View>
      <View style={styles.info}>
        {!badgesBelowName ? <SessionUserBadges userId={userId} badges={profile.data?.appearance?.badges} /> : null}
        <View style={styles.nameRow}>
          <UserNickname userId={userId} numberOfLines={1} style={[styles.name, roleColor ? styles.nameTagged : null]}>{nickname}</UserNickname>
          {sex === 1 || sex === 2 || age ? (
            <View style={styles.genderRow}>
              {sex === 1 || sex === 2 ? <Image source={sex === 2 ? femaleIcon : maleIcon} style={styles.genderIcon} /> : null}
              {age ? <Text style={[styles.age, { color: sex === 2 ? "#FF42A1" : "#3DA5FF" }]}>{age}</Text> : null}
            </View>
          ) : null}
        </View>
        {badgesBelowName ? <SessionUserBadges userId={userId} badges={profile.data?.appearance?.badges} /> : null}
        {roleColor && roleName ? (
          <View style={[styles.roleTag, { backgroundColor: roleColor.bg }]}>
            <Text style={[styles.roleText, { color: roleColor.text }]}>{roleName}</Text>
          </View>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  highlighted: { backgroundColor: "#FFE5EB" },
  rankBox: { width: 20, alignItems: "flex-start" },
  rank: { color: "#979799", fontSize: 20, lineHeight: 24, ...getDDinProStyle(600) },
  // 描边对齐设计稿 Avatar 组件（0.5px 白 60%）
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#F2F2F2", borderWidth: 0.5, borderColor: "rgba(255,255,255,0.6)" },
  avatarSlot: { width: 42, height: 42, flexShrink: 0, flexGrow: 0, overflow: "visible" },
  avatarPosition: { position: "absolute", left: 0, top: 0 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  // 无岗位 tag 时按设计稿 Medium #0A0A0A，带 tag 时 Semibold #0D0D0F
  name: { color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500", flexShrink: 1 },
  nameTagged: { color: "#0D0D0F", fontWeight: "600" },
  genderRow: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 },
  genderIcon: { width: 12, height: 12 },
  age: { fontSize: 12, lineHeight: 18, fontWeight: "500" },
  roleTag: { alignSelf: "flex-start", borderRadius: 3, paddingHorizontal: 4, paddingVertical: 1 },
  roleText: { fontSize: 10, lineHeight: 14, fontWeight: "600" },
});
