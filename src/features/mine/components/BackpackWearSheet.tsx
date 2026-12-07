import { Dismiss16Regular } from "@fluentui/react-native-icons";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type BackpackItem } from "../backpack";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { BackpackPropPreview } from "./BackpackPropPreview";
import { backpackColors } from "./backpack-theme";

type BackpackWearSheetProps = {
  /** 要操作的道具；关闭退场期间由调用方继续保留，避免动画中内容闪空 */
  item: BackpackItem | null;
  visible: boolean;
  submitting: boolean;
  onClose: () => void;
  /** 退场动画结束、弹层卸载后回调 */
  onClosed: () => void;
  onConfirm: (item: BackpackItem) => void;
};

/**
 * 设计稿「actionsheet/custom」：标题 16/500 + 右上关闭、24 留白内 110 预览、
 * 底部通栏 42 高按钮（未佩戴「立即佩戴」品牌色填充 / 佩戴中「取消佩戴」品牌色描边）。
 */
export function BackpackWearSheet({
  item,
  visible,
  submitting,
  onClose,
  onClosed,
  onConfirm,
}: BackpackWearSheetProps) {
  const insets = useSafeAreaInsets();
  const wearing = item?.wearing ?? false;

  const handleConfirm = () => {
    if (submitting || !item) {
      return;
    }
    onConfirm(item);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      dismissOnBackdropPress={!submitting}
      contentStyle={styles.sheet}
      backdropStyle={styles.backdrop}
    >
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {item?.name ?? ""}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭"
          disabled={submitting}
          hitSlop={6}
          onPress={onClose}
          style={styles.close}
        >
          <Dismiss16Regular color={backpackColors.sheetClose} width={16} height={16} />
        </Pressable>
      </View>
      <View style={styles.stage}>
        {item ? <BackpackPropPreview item={item} kind="sheet" /> : null}
      </View>
      {/* 底部按钮区：按钮下留 16 + 安全区 */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: submitting, disabled: submitting }}
          disabled={submitting}
          onPress={handleConfirm}
          style={({ pressed }) => [
            styles.button,
            wearing ? styles.buttonOutline : styles.buttonFill,
            !submitting && pressed && styles.buttonPressed,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color={wearing ? backpackColors.brand : "#FFFFFF"} size="small" />
          ) : (
            <Text style={[styles.buttonText, wearing && styles.buttonOutlineText]}>
              {wearing ? "取消佩戴" : "立即佩戴"}
            </Text>
          )}
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: "hidden",
  },
  backdrop: { backgroundColor: backpackColors.sheetMask },
  header: {
    height: 56,
    justifyContent: "center",
    paddingLeft: 16,
    paddingRight: 56,
  },
  title: {
    color: backpackColors.title,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
  },
  // 关闭热区 32×32，距右 12、距顶 12
  close: {
    position: "absolute",
    right: 12,
    top: 12,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  stage: {
    paddingVertical: 24,
    alignItems: "center",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  button: {
    height: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonFill: { backgroundColor: backpackColors.brand },
  buttonOutline: {
    backgroundColor: backpackColors.card,
    borderWidth: 1,
    borderColor: backpackColors.brand,
  },
  buttonPressed: { opacity: 0.8 },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  buttonOutlineText: { color: backpackColors.brand },
});
