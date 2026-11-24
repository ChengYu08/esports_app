import { DismissCircle16Filled } from "@fluentui/react-native-icons";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { parseChannelPasswordRejection, type ChannelPasswordRejection } from "../channel-password";

const BRAND = "#FE1F4C";
const TEXT = "#0D0D0F";
const ERROR_TEXT = "#FE4267";

type Props = {
  visible: boolean;
  /** 提交密码校验：null 表示通过（由调用方负责关闭弹窗并进房），失败返回结构化错误 */
  onSubmit: (password: string) => Promise<ChannelPasswordRejection | null>;
  onClose: () => void;
  /** 打开时已处于密码锁定的剩余秒数（锁定登记跨弹窗开关保持）：>0 时弹窗直接以锁定态打开 */
  initialLockSeconds?: number;
};

/** 频道密码房输密弹窗（常态对齐设计稿 3231-122113：宽 295 白底圆角 12、遮罩 70%、placeholder「密码」；错误/锁定态沿用 3308-140567/140574） */
export function ChannelRoomPasswordDialog({ visible, onSubmit, onClose, initialLockSeconds }: Props) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ChannelPasswordRejection | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  // Android 的 Modal 是独立 Dialog 窗口：键盘弹出时系统原生缩小窗口但 JS 布局感知不到（对齐 BottomSheet 实测结论），
  // 用键盘事件高度给居中容器加底部内边距，把弹窗整体抬到软键盘之上；iOS 交给 KeyboardAvoidingView 处理
  const [androidKeyboardPadding, setAndroidKeyboardPadding] = useState(0);
  const inputRef = useRef<TextInput>(null);
  // 锁定中禁止输入与确认：secondsLeft > 0 走倒计时解锁，= 0 表示服务端未下发时长、关闭弹窗才能解除
  const locked = Boolean(error && error.kind === "locked");

  // Android：监听键盘高度驱动容器 paddingBottom，键盘收起归零
  useEffect(() => {
    if (Platform.OS !== "android") {
      return;
    }
    const showSubscription = Keyboard.addListener("keyboardDidShow", (event) => {
      setAndroidKeyboardPadding(event.endCoordinates.height);
    });
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      setAndroidKeyboardPadding(0);
    });
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  // 弹窗每次打开/关闭都复位本地状态（对齐 PC 端 watch visible 清理逻辑）；关闭时顺带收起软键盘，
  // 避免 Modal 关闭后键盘残留遮挡下层页面。
  // 打开时带锁定登记（锁内重开弹窗）：直接进锁定态（输入禁用+倒计时），不放行输密——
  // 后端锁定期内连正确密码也会拒绝，放行输入只会让用户输完再被拦
  useEffect(() => {
    if (!visible) {
      Keyboard.dismiss();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 弹窗关闭即同步复位输入态，刻意为之
      setPassword("");
      setBusy(false);
      setError(null);
      setSecondsLeft(0);
      return;
    }
    if (initialLockSeconds != null && initialLockSeconds > 0) {
      const rejection = parseChannelPasswordRejection(`房间密码已锁定，剩余${initialLockSeconds}秒`);
      if (rejection.kind === "locked") {
        setSecondsLeft(rejection.secondsLeft);
        setError(rejection);
      }
    }
  }, [visible, initialLockSeconds]);

  // 锁定倒计时：到点清掉错误恢复可输入（对齐 PC 端 unlockAt 定时器）
  useEffect(() => {
    if (!locked || secondsLeft <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((current) => {
        if (current <= 1) {
          setError(null);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [locked, secondsLeft]);

  // 打开后自动聚焦并拉起软键盘：等 Modal 转场结束再聚焦，iOS 转场中聚焦会被打断、Android 窗口未稳定时拉不起键盘
  function handleModalShow() {
    setTimeout(() => {
      inputRef.current?.focus();
    }, 150);
  }

  async function confirm() {
    if (busy || locked) {
      return;
    }
    const value = password.trim();
    if (!value) {
      setError({ kind: "wrong", message: "请输入密码" });
      return;
    }
    setBusy(true);
    let rejection: ChannelPasswordRejection | null;
    try {
      rejection = await onSubmit(value);
    } catch {
      rejection = { kind: "wrong", message: "进入房间失败，请稍后重试" };
    }
    setBusy(false);
    if (rejection == null) {
      // 校验通过：调用方会关闭弹窗，这里只清本地输入态
      setPassword("");
      setError(null);
      return;
    }
    // 锁定后清空已输密码（对齐 PC 端）；密码错误保留输入便于修改
    if (rejection.kind === "locked") {
      setPassword("");
      setSecondsLeft(rejection.secondsLeft);
    }
    setError(rejection);
  }

  function changePassword(value: string) {
    setPassword(value);
    // 重新输入即清掉上一次的错误提示（对齐 PC 端 onInput）
    if (error != null) {
      setError(null);
    }
  }

  function clearPassword() {
    changePassword("");
  }

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose} onShow={handleModalShow}>
      <KeyboardAvoidingView
        style={[styles.backdrop, Platform.OS === "android" ? { paddingBottom: androidKeyboardPadding } : null]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.dialog}>
          <View style={styles.content}>
            <Text style={styles.title}>输入房间密码</Text>
            <View style={styles.body}>
              <View style={[styles.inputBox, error != null && styles.inputBoxError]}>
                <TextInput
                  ref={inputRef}
                  style={styles.input}
                  value={password}
                  onChangeText={changePassword}
                  onSubmitEditing={confirm}
                  placeholder="密码"
                  placeholderTextColor="#CACACC"
                  secureTextEntry
                  maxLength={8}
                  editable={!locked && !busy}
                  accessibilityLabel="房间密码输入框"
                />
                {password.length > 0 ? (
                  <Pressable accessibilityLabel="清空密码" onPress={clearPassword} style={styles.clear} hitSlop={6}>
                    <DismissCircle16Filled color="#989899" />
                  </Pressable>
                ) : null}
              </View>
              {error != null ? <Text style={styles.errorText}>{error.message}</Text> : null}
            </View>
          </View>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" style={styles.cancelButton} onPress={onClose}>
              <Text style={styles.cancelText}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy || locked }}
              style={[styles.confirmButton, (busy || locked) && styles.confirmDisabled]}
              onPress={busy || locked ? undefined : confirm}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>确认</Text>}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // 遮罩对齐设计稿 Overlay 01 - 70%
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.7)" },
  dialog: { width: 295, borderRadius: 12, backgroundColor: "#FFFFFF" },
  content: { gap: 12, padding: 16 },
  title: { color: TEXT, fontSize: 16, lineHeight: 24, fontWeight: "600", textAlign: "center" },
  body: { gap: 4 },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#F5F6F7",
    // 常态保持 0.5 透明描边，错误态换红色不引起布局跳动（对齐设计稿 error 描边 0.5px）
    borderWidth: 0.5,
    borderColor: "transparent",
  },
  inputBoxError: { borderColor: ERROR_TEXT },
  input: { flex: 1, minWidth: 0, paddingVertical: 0, color: TEXT, fontSize: 14, lineHeight: 22 },
  clear: { width: 18, height: 18, alignItems: "center", justifyContent: "center" },
  errorText: { color: ERROR_TEXT, fontSize: 12, lineHeight: 18, paddingHorizontal: 4, paddingTop: 8 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    height: 56,
    paddingTop: 4,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  cancelButton: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: BRAND,
    backgroundColor: "#FFFFFF",
  },
  cancelText: { color: BRAND, fontSize: 14, lineHeight: 22, fontWeight: "600" },
  confirmButton: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: BRAND,
  },
  confirmDisabled: { opacity: 0.4 },
  confirmText: { color: "#FFFFFF", fontSize: 14, lineHeight: 22, fontWeight: "600" },
});
