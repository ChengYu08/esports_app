import { requireOptionalNativeModule } from "expo";
import { BlurTargetView, BlurView } from "expo-blur";
import { memo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

import type { GodListItem } from "@/features/god/api/god.api";
import { VoicePlayButton } from "@/shared/audio/VoicePlayButton";
import { CachedImage } from "@/shared/ui/CachedImage";
import { FadeInImage } from "@/shared/ui/FadeInImage";

const blurAvailable = requireOptionalNativeModule("ExpoBlur") != null;

const maleIcon = require("../../../../assets/svgs/gender-male.svg");
const femaleIcon = require("../../../../assets/svgs/gender-female.svg");
const emptyAvatar = require("../../../../assets/images/icon.png");

type GodListCardProps = {
  item: GodListItem;
  gameIconUrl?: string;
  tagColor: string;
  playingUrl: string | null;
  onToggleVoice: (voiceUrl: string) => void;
  onPress: () => void;
};

/** 首页大神列表专用卡片，俱乐部成员列表继续使用共享卡片样式。 */
export const GodListCard = memo(function GodListCard({
  item,
  gameIconUrl,
  tagColor,
  playingUrl,
  onToggleVoice,
  onPress,
}: GodListCardProps) {
  const blurTargetRef = useRef<View>(null);
  const AvatarTarget = item.voiceUrl && blurAvailable ? BlurTargetView : View;
  const online = item.onlineStatus === 1;
  const busy = item.gameStatus === 1;
  const identityLine = [item.gameName, item.modeName, item.levelName]
    .filter(Boolean)
    .join(" | ");
  const highlightLine = item.signature || item.serviceName;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.nickname}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.avatarColumn}>
        <View style={[styles.avatarRing, online && styles.avatarRingOnline]}>
          <AvatarTarget ref={blurTargetRef} style={styles.avatarTarget}>
            <FadeInImage
              source={item.avatar ? { uri: item.avatar } : emptyAvatar}
              style={styles.avatar}
              contentFit="cover"
            />
          </AvatarTarget>
        </View>
        {item.voiceUrl ? (
          blurAvailable ? (
            <BlurView
              blurTarget={blurTargetRef}
              blurMethod="dimezisBlurViewSdk31Plus"
              intensity={35}
              tint="light"
              style={styles.voicePill}
            >
              <VoicePlayButton
                url={item.voiceUrl}
                duration={item.voiceDurationSeconds}
                tone="light"
                playingUrl={playingUrl}
                onToggleVoice={onToggleVoice}
              />
            </BlurView>
          ) : (
            <View style={[styles.voicePill, styles.voicePillFallback]}>
              <VoicePlayButton
                url={item.voiceUrl}
                duration={item.voiceDurationSeconds}
                tone="light"
                playingUrl={playingUrl}
                onToggleVoice={onToggleVoice}
              />
            </View>
          )
        ) : null}
      </View>

      <View style={styles.content}>
        <View style={styles.nameRow}>
          <Text numberOfLines={1} style={styles.name}>
            {item.nickname}
          </Text>
          {item.tagName ? (
            <View style={[styles.levelTag, { backgroundColor: tagColor }]}>
              <Text style={styles.levelTagText}>{item.tagName}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.identityRow}>
          {gameIconUrl ? (
            <FadeInImage
              source={{ uri: gameIconUrl }}
              style={styles.gameIcon}
              contentFit="cover"
            />
          ) : null}
          <Text numberOfLines={1} style={styles.identityText}>
            {identityLine || "暂无游戏信息"}
          </Text>
          {item.sex === 1 || item.sex === 2 ? (
            <CachedImage
              source={item.sex === 1 ? maleIcon : femaleIcon}
              style={[
                styles.genderIcon,
                item.sex === 1 ? styles.genderMale : styles.genderFemale,
              ]}
            />
          ) : null}
          {item.age != null ? (
            <Text style={styles.ageText}>{item.age}</Text>
          ) : null}
          {online ? (
            <View style={[styles.statusTag, busy ? styles.busyTag : styles.idleTag]}>
              <Text style={[styles.statusText, busy ? styles.busyText : styles.idleText]}>
                {busy ? "游戏中" : "空闲中"}
              </Text>
            </View>
          ) : null}
        </View>

        <Text numberOfLines={1} style={styles.metricsText}>
          <Text style={styles.metricLabel}>服务价 </Text>
          <Text style={styles.metricValue}>{item.price}钻石</Text>
          <Text style={styles.metricLabel}>  已接单 </Text>
          <Text style={styles.metricValue}>{item.orderCount}</Text>
        </Text>

        {highlightLine ? (
          <Text numberOfLines={1} style={styles.highlightText}>
            {highlightLine}
          </Text>
        ) : null}
      </View>

    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    minHeight: 116,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: "#FFF",
  },
  cardPressed: { backgroundColor: "#FFF7F9" },
  avatarColumn: {
    width: 76,
    height: 82,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  avatarRing: {
    width: 76,
    height: 76,
    padding: 2,
    borderWidth: 1.5,
    borderColor: "transparent",
    borderRadius: 38,
    backgroundColor: "#FFF",
  },
  avatarRingOnline: { borderColor: "#14A357" },
  avatarTarget: {
    flex: 1,
    overflow: "hidden",
    borderRadius: 36,
  },
  avatar: { width: "100%", height: "100%", borderRadius: 36 },
  voicePill: {
    position: "absolute",
    left: 10,
    bottom: 0,
    minWidth: 48,
    height: 22,
    overflow: "hidden",
    borderWidth: 0.5,
    borderColor: "#FFF",
    borderRadius: 11,
    paddingVertical: 2,
    paddingLeft: 3,
    paddingRight: 5,
  },
  voicePillFallback: { backgroundColor: "rgba(255, 255, 255, 0.84)" },
  content: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: {
    height: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  name: {
    flex: 1,
    flexShrink: 1,
    color: "#0D0D0F",
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
  },
  levelTag: {
    height: 18,
    justifyContent: "center",
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  levelTagText: {
    color: "#FFF",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "600",
    includeFontPadding: false,
  },
  statusTag: {
    height: 18,
    justifyContent: "center",
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  busyTag: { backgroundColor: "#FFF4EB" },
  idleTag: { backgroundColor: "#E6FAEF" },
  statusText: { fontSize: 9, lineHeight: 13, fontWeight: "500" },
  busyText: { color: "#F5821D" },
  idleText: { color: "#14A357" },
  identityRow: {
    height: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  gameIcon: { width: 14, height: 14, borderRadius: 3 },
  identityText: {
    flexShrink: 1,
    color: "#979799",
    fontSize: 11,
    lineHeight: 18,
  },
  genderIcon: { width: 11, height: 11 },
  genderMale: { tintColor: "#3DA5FF" },
  genderFemale: { tintColor: "#FF42A1" },
  ageText: { color: "#979799", fontSize: 10, lineHeight: 16 },
  metricsText: {
    height: 18,
    color: "#979799",
    fontSize: 11,
    lineHeight: 18,
  },
  metricLabel: { color: "#979799", fontSize: 11, lineHeight: 18 },
  metricValue: {
    color: "#343436",
    fontSize: 11,
    lineHeight: 18,
    fontWeight: "500",
  },
  highlightText: {
    color: "#F39A4A",
    fontSize: 11,
    lineHeight: 18,
  },
});
