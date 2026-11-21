import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

import type { ExamNotifyCardData } from "../exam-notify-card";

/**
 * 技能考核平台通知卡片（对齐 Figma 2898-108775）：
 * 白底圆角卡片 + 标题 + 正文；未通过的通知右下角「去查看」描边按钮，跳转考核订单页。
 */
export const ExamNotifyCard = memo(function ExamNotifyCard({
  notify,
  onView,
}: {
  notify: ExamNotifyCardData;
  onView?: () => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.content}>
        <Text style={styles.title}>{notify.title}</Text>
        <Text style={styles.body}>{notify.body}</Text>
      </View>
      {notify.passed === false && onView ? (
        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="去查看考核订单"
            onPress={onView}
            style={styles.viewButton}
          >
            <Text style={styles.viewButtonText}>去查看</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 12,
    gap: 12,
  },
  content: { gap: 8 },
  title: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  body: {
    color: "#0A0A0A",
    fontSize: 12,
    lineHeight: 18,
  },
  footer: { flexDirection: "row", justifyContent: "flex-end" },
  viewButton: {
    minWidth: 72,
    height: 26,
    borderRadius: 999,
    borderWidth: 0.5,
    borderColor: "#FE1F4C",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  viewButtonText: {
    color: "#FE1F4C",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
  },
});
