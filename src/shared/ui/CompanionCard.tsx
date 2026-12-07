import { UserNickname } from "@/features/auth/UserNickname";
import { requireOptionalNativeModule } from "expo";
import { BlurTargetView, BlurView } from "expo-blur";
import { memo, useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { VoicePlayButton } from "@/shared/audio/VoicePlayButton";
import { getDDinProStyle } from "@/shared/theme/typography";
import { CachedImage } from "@/shared/ui/CachedImage";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { UserAvatar as PlainUserAvatar } from "@/shared/ui/UserAvatar";
import { FadeInImage } from "@/shared/ui/FadeInImage";

const blurAvailable = requireOptionalNativeModule("ExpoBlur") != null;

const maleIcon = require("../../../assets/svgs/gender-male.svg");
const femaleIcon = require("../../../assets/svgs/gender-female.svg");
const emptyAvatar = require("../../../assets/mine/mine-avatar.png");
const statusPlayingIcon = require("../../../assets/svgs/club-status-playing.svg");
const statusIdleIcon = require("../../../assets/svgs/club-status-idle.svg");

export type CompanionCardProps = {
  nickname: string;
  avatar: string;
  userId?: string | number;
  showAvatarFrame?: boolean;
  badgeContent?: ReactNode;
  sex: number;
  age: number | null;
  /** 第三行标签文案：空则不渲染标签，取值由业务侧决定 */
  introTagText?: string;
  /** 第三行标签背景色：由业务侧传入（大神：后端移动端色值/色板兜底；俱乐部：后台通用色值） */
  introTagColor?: string;
  gameName?: string;
  gameIconUrl?: string;
  modeName?: string;
  levelName?: string;
  serviceName?: string;
  signature?: string;
  onlineStatus: number;
  gameStatus: number;
  price: number;
  orderCount: number;
  voiceUrl: string | null;
  voiceDurationSeconds: number | null;
  voicePlayingUrl: string | null;
  onToggleVoice: (voiceUrl: string) => void;
  onPress: () => void;
};

/** 陪玩师卡片（大神列表 / 俱乐部主页共用）：纯 UI 组件，跳转、语音播放与第三行标签的文案取色均由父级注入 */
export const CompanionCard = memo(function CompanionCard({
  nickname,
  avatar,
  userId,
  showAvatarFrame = true,
  badgeContent,
  sex,
  age,
  introTagText,
  introTagColor,
  gameName,
  gameIconUrl,
  modeName,
  levelName,
  serviceName,
  signature,
  onlineStatus,
  gameStatus,
  price,
  orderCount,
  voiceUrl,
  voiceDurationSeconds,
  voicePlayingUrl,
  onToggleVoice,
  onPress,
}: CompanionCardProps) {
  const blurTargetRef = useRef<View>(null);
  // 无语音条时不需要为模糊底图采集内容，用普通 View 避免每张卡多建一个原生视图
  const AvatarTarget = voiceUrl && blurAvailable ? BlurTargetView : View;
  const online = onlineStatus === 1;
  const busy = gameStatus === 1;
  // 第三行文案：模式 / 等级 / 服务 斜杠分割纯文本，接口未配置时兜底个性签名
  const introLine =
    [modeName, levelName, serviceName].filter(Boolean).join(" / ") ||
    signature ||
    "保持一点神秘感...";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardLeft}>
        <AvatarTarget ref={blurTargetRef} style={styles.avatar}>
          {/* 头像走原生渐入：网络图加载完成后在 UI 线程渐入，避免长列表滑动时大量头像突兀弹出 */}
          {showAvatarFrame ? (
            <UserAvatar userId={userId} source={avatar ? { uri: avatar } : emptyAvatar} size={100} imageStyle={styles.avatar} fadeIn />
          ) : (
            <PlainUserAvatar source={avatar ? { uri: avatar } : emptyAvatar} size={100} imageStyle={styles.avatar} fadeIn />
          )}
        </AvatarTarget>
        {voiceUrl && (blurAvailable ? (
          <BlurView
            blurTarget={blurTargetRef}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={35}
            tint="light"
            style={styles.voicePill}
          >
            <VoicePlayButton url={voiceUrl} duration={voiceDurationSeconds} tone="light" playingUrl={voicePlayingUrl} onToggleVoice={onToggleVoice} />
          </BlurView>
        ) : (
          <View style={[styles.voicePill, styles.voicePillFallback]}>
            <VoicePlayButton url={voiceUrl} duration={voiceDurationSeconds} tone="light" playingUrl={voicePlayingUrl} onToggleVoice={onToggleVoice} />
          </View>
        ))}

      </View>
      <View style={styles.cardRight}>
        <View style={styles.cardContent}>
          <View style={styles.nameRow}>
            <UserNickname userId={userId} numberOfLines={1} style={styles.name}>{nickname}</UserNickname>
            {sex === 1 || sex === 2 ? (
              <CachedImage
                source={sex === 1 ? maleIcon : femaleIcon}
                style={[
                  styles.genderIcon,
                  sex === 1 ? styles.genderMale : styles.genderFemale,
                ]}
              />
            ) : null}
            {age != null && (sex === 1 || sex === 2) ? (
              <Text
                style={[
                  styles.ageText,
                  sex === 1 ? styles.ageTextMale : styles.ageTextFemale,
                ]}
              >
                {age}
              </Text>
            ) : null}
            {online ? (
              <View
                style={[
                  styles.statusTag,
                  busy ? styles.statusBusyBg : styles.statusIdleBg,
                ]}
              >
                <CachedImage
                  source={busy ? statusPlayingIcon : statusIdleIcon}
                  style={[
                    styles.statusTagIcon,
                    busy ? styles.statusIconBusy : styles.statusIconIdle,
                  ]}
                />
                <Text
                  style={[
                    styles.statusTagText,
                    busy ? styles.statusBusyText : styles.statusIdleText,
                  ]}
                >
                  {busy ? "游戏中" : "空闲中"}
                </Text>
              </View>
            ) : null}
          </View>
          {badgeContent}
          {gameName ? (
            <View style={styles.gameTag}>
              {gameIconUrl ? (
                <FadeInImage
                  source={{ uri: gameIconUrl }}
                  style={styles.gameTagIcon}
                  contentFit="cover"
                />
              ) : null}
              <Text style={styles.gameTagText}>{gameName}</Text>
            </View>
          ) : null}
          <View style={styles.introRow}>
            {introTagText ? (
              <View
                style={[
                  styles.levelTag,
                  { backgroundColor: introTagColor || "#C0C4CC" },
                ]}
              >
                <Text style={styles.levelTagText}>{introTagText}</Text>
              </View>
            ) : null}
            <Text numberOfLines={1} style={styles.introText}>
              {introLine}
            </Text>
          </View>
        </View>
        <View style={styles.priceRow}>
          <View style={styles.priceWrap}>
            <Text style={styles.price}>{price}</Text>
            <Text style={styles.diamond}>钻石</Text>
          </View>
          <View style={styles.salesWrap}>
            <Text style={styles.salesLabel}>销量</Text>
            <Text style={styles.salesValue}>{orderCount}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    gap: 12,
    // 设计稿卡片高 132（左侧头像 100 + 上下各 16），底部拆开写以便在保留上方行距的前提下收回多余留白
    paddingTop: 16,
    paddingBottom: 13,
    paddingHorizontal: 16,
  },
  cardPressed: { backgroundColor: "#F7F7F7" },
  cardLeft: { width: 100, height: 100 },
  avatar: { width: 100, height: 100, borderRadius: 8 },
  voicePill: {
    position: "absolute",
    left: 6,
    bottom: 6,
    backgroundColor: "rgba(255,255,255,0.75)",
    minWidth: 49,
    height: 23,
    overflow: "hidden",
    borderWidth: 0.5,
    borderColor: "#FFF",
    borderRadius: 99,
    paddingVertical: 3,
    paddingLeft: 4,
    paddingRight: 6,
  },
  voicePillFallback: { backgroundColor: "rgba(255,255,255,0.75)" },
  cardRight: {
    flex: 1,
    justifyContent: "space-between",
    // 价格行与上方内容的最小间距，只作用于价格行，不影响上方各行行距
    gap: 5,
  },
  cardContent: { gap: 4 },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  name: {
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
    flexShrink: 1,
  },
  genderIcon: { width: 12, height: 12 },
  genderMale: { tintColor: "#3DA5FF" },
  genderFemale: { tintColor: "#FF42A1" },
  ageText: { fontSize: 12, lineHeight: 18, fontWeight: "500" },
  ageTextMale: { color: "#3DA5FF" },
  ageTextFemale: { color: "#FF42A1" },
  statusTag: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    borderRadius: 3,
    // 设计稿 L2 Tag：高 16（文字 14 + 上下 1）、左右 3
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  statusBusyBg: { backgroundColor: "#FFF4EB" },
  statusIdleBg: { backgroundColor: "#E6FAEF" },
  statusTagIcon: { width: 10, height: 10 },
  statusIconBusy: { tintColor: "#F5821D" },
  statusIconIdle: { tintColor: "#14A357" },
  statusTagText: { fontSize: 10, lineHeight: 14, fontWeight: "500" },
  statusBusyText: { color: "#F5821D" },
  statusIdleText: { color: "#14A357" },
  gameTag: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFF4EB",
    borderRadius: 3,
    // 设计稿 tag/game：高 16（文字 14 + 上下 1）、右 4
    paddingRight: 4,
    paddingVertical: 1,
  },
  gameTagIcon: { width: 16, height: 16, borderRadius: 3 },
  gameTagText: {
    color: "#B25C15",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "500",
  },
  introRow: {
    flexDirection: "row",
    // 标签与右侧文案垂直居中对齐，间距与卡内其他行一致为 4
    alignItems: "center",
    gap: 4,
  },
  levelTag: {
    // 设计稿 Tag/陪玩：水平 padding 2、圆角 2，高度较 14 增加 2 单位
    borderRadius: 2,
    paddingHorizontal: 2,
    height: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  // 关闭 Android 字体额外 padding，保证 10/13 文字在 16 高标签内垂直居中
  levelTagText: {
    color: "#FFF",
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "500",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  introText: {
    flex: 1,
    color: "#979799",
    fontSize: 11,
    lineHeight: 16,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  priceWrap: { flexDirection: "row", alignItems: "flex-end", gap: 4 },
  // 固定行盒为设计稿 24，避免字体缩放把价格行撑到 26 从而拉高整张卡片
  price: {
    ...getDDinProStyle(600),
    color: "#FE1F4C",
    fontSize: 20,
    lineHeight: 24,
    height: 24,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  diamond: { fontSize: 11, fontWeight: "400", color: "#979799", lineHeight: 16, marginLeft: 2 },
  salesWrap: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  salesLabel: { color: "#979799", fontSize: 12, lineHeight: 18 },
  salesValue: { color: "#7F7F80", fontSize: 12, lineHeight: 18 },
});
