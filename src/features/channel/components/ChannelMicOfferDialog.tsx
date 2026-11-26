import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

const BRAND = "#FE1F4C";
const TEXT = "#0D0D0F";
const BODY_TEXT = "#656566";

type Props = {
  visible: boolean;
  /** 服务端下发的确认截止时间戳（毫秒）：倒计时展示与超时顺延口径以它为准（对齐 PC 端 offerExpiresAt） */
  expiresAt: number | null;
  /** 确认上麦：占用预留席位开始连麦 */
  onConfirm: () => void;
  /** 拒绝：退出排队，席位顺延给下一位 */
  onDecline: () => void;
};

/** 秒数格式化为 mm:ss（设计稿「超时自动顺延 00:54」口径） */
function formatCountdown(seconds: number) {
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

/** 频道麦序排队上麦确认弹窗（设计稿 3231-121160：宽 295 白底圆角 12、遮罩 70%、拒绝/确认上麦双按钮）。
 * 只承载交互展示：资格与超时顺延推进由服务端决定（对齐 PC 端 useChannelMicOffer 的注释口径） */
export function ChannelMicOfferDialog({ visible, expiresAt, onConfirm, onDecline }: Props) {
  const [secondsLeft, setSecondsLeft] = useState(0);

  // 倒计时按服务端截止时间每秒刷新，走完停在 00:00（弹窗随即由屏幕层收起）
  useEffect(() => {
    if (!visible || expiresAt == null) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [visible, expiresAt]);

  // 对齐 PC 端 closeOnOverlayClick/closeOnEscKeydown=false + hideClose：必须二选一或等超时，不提供旁路关闭
  function ignoreRequestClose() {}

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={ignoreRequestClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <View style={styles.content}>
            <Text style={styles.title}>上麦提示</Text>
            <View style={styles.body}>
              <Text style={styles.message}>轮到你上麦啦！点击确认上麦开聊吧！</Text>
              <Text style={styles.countdown}>超时自动顺延 {formatCountdown(secondsLeft)}</Text>
            </View>
          </View>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" style={styles.declineButton} onPress={onDecline}>
              <Text style={styles.declineText}>拒绝</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.confirmButton} onPress={onConfirm}>
              <Text style={styles.confirmText}>确认上麦</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// 遮罩对齐设计稿 Overlay 01 - 70%，弹窗结构与输密弹窗（3231-122113）同族
const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.7)" },
  dialog: { width: 295, borderRadius: 12, backgroundColor: "#FFFFFF" },
  content: { gap: 12, padding: 16 },
  title: { color: TEXT, fontSize: 16, lineHeight: 24, fontWeight: "600", textAlign: "center" },
  body: { gap: 4 },
  message: { color: BODY_TEXT, fontSize: 14, lineHeight: 22 },
  countdown: { color: BRAND, fontSize: 14, lineHeight: 22 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    height: 56,
    paddingTop: 4,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  declineButton: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: BRAND,
    backgroundColor: "#FFFFFF",
  },
  declineText: { color: BRAND, fontSize: 14, lineHeight: 22, fontWeight: "600" },
  confirmButton: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: BRAND,
  },
  confirmText: { color: "#FFFFFF", fontSize: 14, lineHeight: 22, fontWeight: "600" },
});
