import { Copy16Regular } from "@fluentui/react-native-icons";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

import { SYSTEM_FONT } from "@/shared/theme/typography";

/** 订单详情信息行：左侧标签、右侧值，支持复制按钮与大神端样式 */
export function OrderDetailInfoRow({
  label,
  value,
  copy,
  onCopy,
  acceptStyle = false,
  multiline = false,
  amount = label === "实付款" || label === "合计",
}: {
  label: string;
  value: string;
  copy?: boolean;
  onCopy?: () => void;
  acceptStyle?: boolean;
  multiline?: boolean;
  amount?: boolean;
}) {
  return (
    <View
      style={[
        styles.infoRow,
        acceptStyle && styles.acceptRow,
        multiline && styles.multilineInfoRow,
      ]}
    >
      <Text style={[styles.label, acceptStyle && styles.acceptLabel]}>
        {label}
      </Text>
      <View style={[styles.infoValue, acceptStyle && styles.acceptInfoValue]}>
        <Text
          style={[
            styles.value,
            acceptStyle && styles.acceptValue,
            amount && styles.amount,
            acceptStyle && amount && styles.acceptAmount,
            multiline && styles.multilineValue,
          ]}
        >
          {value}
        </Text>
        {copy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="复制订单编号"
            hitSlop={8}
            onPress={onCopy}
          >
            <Copy16Regular
              color="#808080"
              width={16}
              height={16}
              style={styles.copy}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 34,
  },
  acceptRow: { gap: 12, paddingVertical: 6 },
  label: {
    color: "#7F7F80",
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    lineHeight: 22,
  },
  acceptLabel: {
    width: 112,
    flexShrink: 1,
    color: "#7F7F80",
    fontSize: 14,
    lineHeight: 22,
  },
  infoValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "70%",
  },
  value: {
    color: "#0D0D0F",
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    lineHeight: 22,
    flexShrink: 1,
    textAlign: "right",
  },
  acceptInfoValue: {
    flex: 1,
    minWidth: 0,
    maxWidth: undefined,
    gap: 4,
    justifyContent: "flex-end",
  },
  acceptValue: {
    flexShrink: 1,
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
  },
  multilineInfoRow: { alignItems: "flex-start", minHeight: 44 },
  multilineValue: { textAlign: "right" },
  amount: { color: "#FE1F4C", fontFamily: SYSTEM_FONT, fontWeight: "400" },
  acceptAmount: { fontWeight: "400" },
  copy: { width: 16, height: 16 },
});
