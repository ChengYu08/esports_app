import { router, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createImagePreviewParams } from "@/features/mine/image-preview.params";
import { useClubDetail } from "@/features/home/hooks/use-home-data";
import { ErrorState, LoadingState } from "@/shared/ui/AsyncStates";
import { CachedImage } from "@/shared/ui/CachedImage";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { SYSTEM_FONT } from "@/shared/theme/typography";

const COLORS = {
  brand: "#FE1F4C",
  textDark: "#0D0D0F",
  textSecondary: "#656566",
  white: "#FFFFFF",
  border: "#E9E9EB",
  metaBg: "#F7F7F8",
} as const;

/** 后端 LocalDateTime（ISO 字符串）→「YYYY年M月D日」；无效返回 null */
function formatSettledTime(value?: string): string | null {
  if (!value) return null;
  const datePart = value.replace("T", " ").trim().slice(0, 10);
  const [year, month, day] = datePart.split("-").map(Number);
  if (!year || !month || !day) return null;
  return `${year}年${month}月${day}日`;
}

export default function ClubQualificationScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useClubDetail(id);
  const club = query.data;

  const settledTimeText = useMemo(
    () => formatSettledTime(club?.settledTime),
    [club?.settledTime],
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="营业资质"
        onBack={() => router.back()}
        titleStyle={styles.navTitle}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />
      {query.isLoading ? (
        <LoadingState />
      ) : query.isError || !club ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
        >
          {/* 俱乐部信息区：logo + 名称 + 成员/俱乐部ID + 介绍 */}
          <View style={styles.infoCard}>
            <View style={styles.infoMain}>
              <CachedImage
                source={club.logoUrl ? { uri: club.logoUrl } : undefined}
                style={styles.logo}
                contentFit="cover"
              />
              <View style={styles.infoCopy}>
                <View style={styles.nameRow}>
                  <Text numberOfLines={1} style={styles.name}>
                    {club.name}
                  </Text>
                  {club.clubTag ? (
                    <View style={styles.tag}>
                      <Text numberOfLines={1} style={styles.tagText}>
                        {club.clubTag}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.metaRow}>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>成员</Text>
                    <Text style={styles.metaValue}>{club.memberCount}人</Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel}>俱乐部ID</Text>
                    <Text style={styles.metaValue}>
                      {club.clubCode ?? club.id}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
            {club.intro ? (
              <View style={styles.introBlock}>
                <Text style={styles.introText}>{club.intro}</Text>
              </View>
            ) : null}
            {settledTimeText ? (
              <View style={styles.settledRow}>
                <Text style={styles.settledLabel}>开业时间</Text>
                <Text style={styles.settledValue}>{settledTimeText}</Text>
              </View>
            ) : null}
          </View>

          {/* 营业资质图片 */}
          <View style={styles.licenseSection}>
            <Text style={styles.licenseTitle}>营业资质</Text>
            {club.businessLicenseUrl ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="预览营业资质图片"
                onPress={() => {
                  router.push({
                    pathname: "/image-preview",
                    params: createImagePreviewParams([club.businessLicenseUrl!], 0),
                  });
                }}
              >
                <CachedImage
                  source={{ uri: club.businessLicenseUrl }}
                  style={styles.licenseImage}
                  contentFit="contain"
                />
              </Pressable>
            ) : (
              <Text style={styles.licenseEmpty}>暂无营业资质图片</Text>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.white },
  navTitle: {
    color: "#0A0A0A",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
    textAlign: "center",
  },
  content: { padding: 16, gap: 12 },
  infoCard: {
    borderRadius: 12,
    backgroundColor: COLORS.metaBg,
    padding: 16,
    gap: 12,
  },
  infoMain: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: "#ECECEE",
  },
  infoCopy: { flex: 1, minWidth: 0, gap: 8 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: {
    flexShrink: 1,
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 28,
  },
  tag: {
    height: 17,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.brand,
    borderRadius: 3,
  },
  tagText: {
    color: COLORS.white,
    fontFamily: SYSTEM_FONT,
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 13,
    includeFontPadding: false,
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 2 },
  metaLabel: {
    color: COLORS.textSecondary,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  metaValue: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  introBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingTop: 12,
  },
  introText: {
    color: COLORS.textSecondary,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 20,
  },
  settledRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingTop: 12,
  },
  settledLabel: {
    color: COLORS.textSecondary,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  settledValue: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  licenseSection: { gap: 8 },
  licenseTitle: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 24,
  },
  licenseImage: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderRadius: 8,
    backgroundColor: "#F0F0F2",
  },
  licenseEmpty: {
    paddingVertical: 24,
    color: COLORS.textSecondary,
    fontFamily: SYSTEM_FONT,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
});
