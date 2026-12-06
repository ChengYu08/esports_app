import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import type { AvatarFrame } from "@/types/avatar";
import { UserNickname } from "@/features/auth/UserNickname";
import type { UserBadge } from "@/types/user-badge";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { ListAnimationRow, type useVerticalAnimationRows } from "@/shared/ui/list-row-animations";
import { Image } from "expo-image";
import { memo } from "react";
import Animated, { FadeIn } from "react-native-reanimated";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ChannelMicState } from "../api/channel.api";
import { ROLE_TAG_COLORS } from "../channel-member-roles";
import type { ChannelMusicIndex } from "../channel-music-indicators";

type Member = { userId: string; nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null; badges?: UserBadge[] | null; roleName?: string; roleCode?: string };

/** 空闲麦位占位图与闭麦角标（Figma 3308-141750 / 3393-124935 切图） */
const SEAT_EMPTY = require("../../../../assets/images/channel/seat-empty.svg");
const SEAT_MUTED = require("../../../../assets/images/channel/seat-muted.svg");
/** 包房音乐角标：红色渐变圆 + 白色音符（Figma 3976-202919 切图），PC 端播放音乐时展示 */
const SEAT_MUSIC = require("../../../../assets/images/channel/seat-music.svg");

export const ChannelSeats = memo(function ChannelSeats({ state, members, speaking, musicByUser, onSeatPress, onMemberPress, onAvatarRef, animationRows, animationsActive }: {
  state: ChannelMicState;
  members: Member[];
  speaking: string[];
  /** 包房音乐播放中的成员索引（userId → 所在麦位 micId，来自 PC 聊天室 KV 播放标识） */
  musicByUser: ChannelMusicIndex;
  onSeatPress: (seatNo: number) => void;
  /** 点击已上麦成员：弹成员信息卡（空位仍走 onSeatPress 上麦） */
  onMemberPress?: (member: { userId: string; nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null; roleName?: string; roleCode?: string; micId?: string }) => void;
  onAvatarRef?: (userId: string, view: View | null) => void;
  animationRows: ReturnType<typeof useVerticalAnimationRows>;
  animationsActive: boolean;
}) {
  return (
    <View style={styles.grid}>
      {Array.from({ length: state.micCount }, (_, index) => {
        const number = index + 1;
        const rowKey = String(number);
        const seat = state.seats.find((item) => item.seatNo === number);
        const member = seat && members.find((item) => String(item.userId) === String(seat.userId));
        const roleColor = member?.roleCode ? ROLE_TAG_COLORS[member.roleCode] : undefined;
        const reserved = state.queue.some((entry) => entry.state === "WAIT_CONFIRM" && entry.offerSeatNo === number);
        const enabled = !seat && !reserved && state.micMode === "FREE";
        const isSpeaking = !!seat && !seat.muted && speaking.includes(String(seat.userId));
        // 包房音乐：标识里的麦位与该成员当前麦位一致才算播放中（换麦后旧标识不误标）
        const isPlayingMusic = !!seat && musicByUser.get(String(seat.userId)) === seat.micId;
        return (
          <ListAnimationRow key={rowKey} visibility={animationRows.visibility} rowKey={rowKey} active={animationsActive}>
            <Pressable
              onLayout={(event) => animationRows.onRowLayout(rowKey, event)}
              style={styles.slot}
              disabled={!enabled && !seat}
              onPress={() => {
                if (seat) {
                  onMemberPress?.({ userId: String(seat.userId), nickname: member?.nickname, headImage: member?.headImage, avatarFrame: member?.avatarFrame, roleName: member?.roleName, roleCode: member?.roleCode, micId: seat.micId });
                  return;
                }
                onSeatPress(number);
              }}
            >
              <View
                ref={seat && onAvatarRef ? (view) => onAvatarRef(String(seat.userId), view) : undefined}
                collapsable={false}
                style={styles.avatarWrap}
              >
                {seat ? (
                  <Animated.View key={String(seat.userId)} entering={FadeIn.duration(180)} style={styles.avatarWrap}>
                    {/* 说话波纹：三圈同心圆，由外到内描边渐实（对齐 Figma） */}
                    {isSpeaking ? (
                      <>
                        <View pointerEvents="none" style={styles.speakingOuter} />
                        <View pointerEvents="none" style={styles.speakingMid} />
                        <View pointerEvents="none" style={styles.speakingInner} />
                      </>
                    ) : null}
                    <UserAvatar userId={seat.userId} frame={member?.avatarFrame} source={member?.headImage ? { uri: member.headImage } : require("../../../../assets/images/avatar_default.webp")} size={36} imageStyle={styles.avatar} />
                    {/* 包房音乐角标 14×14 叠在头像圆右上角（与右下闭麦角标镜像，Figma 3976-202919）：
                        PC 端在房间操作区开启包房音乐后，融云聊天室 KV 会带该成员的播放标识 */}
                    {isPlayingMusic ? <Image source={SEAT_MUSIC} style={styles.music} /> : null}
                    {/* 闭麦角标 14×14 叠在头像圆右下角（左缘贴圆右缘、底对齐圆底，Figma 3393-124935）；开麦不展示任何角标 */}
                    {seat.muted ? <Image source={SEAT_MUTED} style={styles.muted} /> : null}
                  </Animated.View>
                ) : (
                  <Animated.View key="empty" entering={FadeIn.duration(180)}><Image source={SEAT_EMPTY} style={styles.emptyAvatar} /></Animated.View>
                )}
              </View>
              <View style={styles.nameRow}>
                {/* 空闲坐位文案按麦位模式区分（Figma 2943-112237 / 3183-105215）：
                    自由模式提示可点击直接上麦，麦序模式仅展示「空闲」、点击无效果（上麦走底部排队按钮） */}
                <UserNickname userId={seat?.userId} numberOfLines={1} style={styles.name}>{seat ? member?.nickname || `用户${seat.userId}` : reserved ? "" : state.micMode === "FREE" ? "点击上麦" : "空闲"}</UserNickname>
                {member?.roleName && roleColor ? <View style={[styles.tag, { backgroundColor: roleColor.bg }]}><Text style={[styles.tagText, { color: roleColor.text }]}>{member.roleName}</Text></View> : null}
              </View>
              {seat ? <SessionUserBadges userId={seat.userId} badges={member?.badges} height={12} style={styles.badges} /> : null}
            </Pressable>
          </ListAnimationRow>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  // 每行固定 4 个坐位：格子宽度取容器 25%（随屏幕宽度自适应），坐位内容在格内居中，
  // 间距天然随屏幕宽度伸缩——不能加固定 columnGap，否则 4×25% + 间隙必溢出导致每行只剩 3 个；
  // 坐位数 ≤4 时自然只占一行（Figma 3183-105215），行间距固定 16
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, rowGap: 16 },
  slot: { width: "25%", minHeight: 66, alignItems: "center", gap: 2 },
  badges: { maxWidth: "100%" },
  avatarWrap: { width: 48, height: 48, justifyContent: "center", alignItems: "center" },
  avatar: { width: 36, height: 36, borderRadius: 18, borderColor: "#fff", borderWidth: 1 },
  speakingOuter: { position: "absolute", left: -3, top: -3, width: 54, height: 54, borderRadius: 27, backgroundColor: "rgba(47,194,115,0.1)", borderWidth: 0.5, borderColor: "rgba(47,194,115,0.1)" },
  speakingMid: { position: "absolute", left: 0, top: 0, width: 48, height: 48, borderRadius: 24, borderWidth: 0.5, borderColor: "rgba(47,194,115,0.3)" },
  speakingInner: { position: "absolute", left: 3, top: 3, width: 42, height: 42, borderRadius: 21, borderWidth: 0.5, borderColor: "rgba(47,194,115,0.5)" },
  // 闭麦角标：右下角贴头像圆——图标左缘 = 圆右缘（right: -8）、底对齐圆底（bottom: 6，Figma 3393-124935）
  muted: { position: "absolute", right: -8, bottom: 6, width: 14, height: 14 },
  // 包房音乐角标：右上角与闭麦角标镜像（Figma 3976-202869）
  music: { position: "absolute", right: -8, top: 6, width: 14, height: 14 },
  emptyAvatar: { width: 48, height: 48 },
  nameRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, maxWidth: "100%" },
  name: { color: "#fff", fontSize: 10, lineHeight: 14, flexShrink: 1 },
  tag: { borderRadius: 2, paddingHorizontal: 2 },
  tagText: { fontSize: 8, lineHeight: 12 },
});
