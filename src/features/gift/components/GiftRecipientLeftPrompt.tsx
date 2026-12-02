import { Dismiss16Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const illustration = require("../../../../assets/gift/recipient-left.svg");

export function GiftRecipientLeftPrompt({ visible, onDismiss }: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={[styles.backdrop, {
        paddingTop: insets.top + 24,
        paddingBottom: insets.bottom + 24,
        paddingLeft: insets.left + 24,
        paddingRight: insets.right + 24,
      }]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onDismiss} />
        <View accessibilityViewIsModal style={styles.dialog}>
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <Text accessibilityRole="header" style={styles.title}>送礼失败</Text>
            <Text style={styles.message}>{"当前选择的赠送对象已离开房间，\n请重新确认赠送对象"}</Text>
            <Image
              source={illustration}
              style={styles.illustration}
              contentFit="cover"
              contentPosition={{ left: "50%", top: "62.5%" }}
              accessible={false}
            />
          </ScrollView>
          <Pressable accessibilityRole="button" accessibilityLabel="关闭送礼失败提示" onPress={onDismiss} style={styles.close}>
            <Dismiss16Regular color="#222727" width={16} height={16} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.48)" },
  // 沿用 PC 提示卡的比例，窄屏保留两侧留白；横屏和大字体可滚动查看完整内容。
  dialog: { width: "100%", maxWidth: 420, height: 342, maxHeight: "100%", flexShrink: 1, borderRadius: 16, overflow: "hidden", backgroundColor: "#FFFFFF" },
  content: { alignItems: "center", paddingTop: 40, paddingHorizontal: 24, paddingBottom: 24 },
  title: { color: "#222727", fontSize: 24, lineHeight: 32, fontWeight: "600", textAlign: "center" },
  message: { alignSelf: "stretch", color: "rgba(28,28,35,0.6)", fontSize: 16, lineHeight: 24, marginTop: 12, textAlign: "center" },
  illustration: { width: 232, maxWidth: "100%", height: 96, marginTop: 38 },
  // 视觉位置对应 PC 的关闭图标，触控区域扩大到 44，方便手机操作。
  close: { position: "absolute", top: 16, right: 16, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
