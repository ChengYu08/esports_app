import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { backpackColors } from "./backpack-theme";

type BackpackFeedbackProps = {
  message: string;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
};

/** 加载 / 异常反馈块：居中文案 + 描边操作按钮（样式同「我的会员」页反馈区） */
export function BackpackFeedback({ message, loading, actionLabel, onAction }: BackpackFeedbackProps) {
  return (
    <View style={styles.feedback}>
      {loading ? <ActivityIndicator color={backpackColors.textTertiary} /> : null}
      <Text style={styles.feedbackText}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          style={({ pressed }) => [styles.feedbackButton, pressed && styles.pressed]}
        >
          <Text style={styles.feedbackButtonText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  feedback: {
    alignItems: "center",
    gap: 16,
    paddingVertical: 40,
    paddingHorizontal: 24,
  },
  feedbackText: {
    color: backpackColors.textTertiary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  feedbackButton: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: backpackColors.textPrimary,
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  feedbackButtonText: {
    color: backpackColors.textPrimary,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: { opacity: 0.8 },
});
