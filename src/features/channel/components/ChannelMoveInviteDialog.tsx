import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useState } from "react";

import type { ChannelMove } from "../api/channel.api";

type Props = {
  /** 待确认的移动邀请；null 时隐藏弹层，退场期间内容保留 */
  invite: ChannelMove | null;
  /** 同意流程执行中：按钮禁用、同意键转 loading */
  busy?: boolean;
  onAccept: () => void;
  onReject: () => void;
};

/**
 * 被移动成员的确认弹窗（Figma 3329-22881：宽 295 白底圆角 12 居中，
 * 正文「你同意移动到 XX 吗？」+ 拒绝（红描边）/ 同意（红底）双按钮）。
 * 对齐 PC 端 showConfirm：遮罩与返回键均不关闭，只能点拒绝/同意或等邀请过期。
 */
export function ChannelMoveInviteDialog({ invite, busy, onAccept, onReject }: Props) {
  // 退场期间保留最后一次邀请内容，避免正文闪空
  const [lastInvite, setLastInvite] = useState(invite);
  if (invite && invite !== lastInvite) {
    setLastInvite(invite);
  }
  const current = invite ?? lastInvite;
  const visible = Boolean(invite);

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      // 遮罩/返回键不关闭（对齐 PC 端 closeOnOverlayClick=false、closeOnEscKeydown=false、hideClose）
      onRequestClose={() => {}}
    >
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <View style={styles.body}>
            <Text style={styles.message}>你同意移动到{current?.targetRoomName || "目标房间"}吗？</Text>
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="拒绝移动"
              disabled={busy}
              onPress={onReject}
              style={styles.rejectButton}
            >
              <Text style={styles.rejectText}>拒绝</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="同意移动"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={onAccept}
              style={styles.acceptButton}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.acceptText}>同意</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.7)" },
  dialog: { width: 295, borderRadius: 12, backgroundColor: "#FFFFFF" },
  body: { padding: 16 },
  message: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, textAlign: "center" },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    height: 56,
    paddingTop: 4,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  rejectButton: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#FE1F4C",
    backgroundColor: "#FFFFFF",
  },
  rejectText: { color: "#FE1F4C", fontSize: 14, lineHeight: 22, fontWeight: "600" },
  acceptButton: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: "#FE1F4C",
  },
  acceptText: { color: "#FFFFFF", fontSize: 14, lineHeight: 22, fontWeight: "600" },
});
