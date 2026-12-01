import { exchangeGiftBamboo, GIFT_WALLET_QUERY } from "@/features/gift/gift.api";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { WalletCurrencyIcon } from "./WalletBalanceCard";

const EXCHANGE_STEP = 100;

export function WalletExchangeDialog({ balance, token, onClose, onSuccess }: {
  balance: number;
  token: string;
  onClose: () => void;
  onSuccess: (diamondAmount: number) => void;
}) {
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState("");
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const input = useRef<TextInput>(null);
  const exchanged = useRef(false);
  const receivedDiamonds = useRef<number | null>(null);
  // 输入以100竹子为一份，余额校验、钻石预览和兑换请求统一使用实际数量。
  const bambooAmount = Number(quantity) * EXCHANGE_STEP;
  const insufficient = bambooAmount > balance;
  const invalid = !Number.isSafeInteger(bambooAmount) || bambooAmount < EXCHANGE_STEP || bambooAmount % EXCHANGE_STEP !== 0;
  const validationMessage = bambooAmount > 0 && invalid
    ? "兑换数量须为100起兑的整数倍"
    : insufficient ? "竹子余额不足" : "";
  const canSubmit = !busy && !invalid && !insufficient;

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", ({ endCoordinates }) => {
      // 外接键盘只显示系统工具栏时，弹窗继续居中。
      setKeyboardVisible(endCoordinates.height > 100);
    });
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => {
      setKeyboardVisible(false);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  function completeExchange() {
    const amount = receivedDiamonds.current;
    if (amount == null) {
      return;
    }
    receivedDiamonds.current = null;
    onSuccess(amount);
  }

  async function confirmExchange() {
    if (exchanged.current || !canSubmit) {
      return;
    }
    exchanged.current = true;
    setBusy(true);
    try {
      const preview = await exchangeGiftBamboo(token, bambooAmount, true);
      if (!preview.canExchange) {
        throw new Error(preview.blockReason || "当前无法兑换");
      }
      const result = await exchangeGiftBamboo(token, bambooAmount);
      if (!result.canExchange) {
        throw new Error(result.blockReason || "兑换未完成");
      }
      queryClient.invalidateQueries({ queryKey: [...GIFT_WALLET_QUERY, token] });
      queryClient.invalidateQueries({ queryKey: ["gift", "wallet-details", token] });
      queryClient.invalidateQueries({ queryKey: ["pay", "starBalance", token] });
      receivedDiamonds.current = Number(result.diamondAmount);
      Keyboard.dismiss();
      setVisible(false);
      // iOS 等原生弹窗完全关闭再展示成功提示，避免被关闭动画遮挡。
      if (Platform.OS !== "ios") {
        completeExchange();
      }
    } catch (cause) {
      exchanged.current = false;
      setError(cause instanceof Error ? cause.message : "兑换失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal transparent visible={visible} animationType="fade" onDismiss={completeExchange} onRequestClose={busy ? undefined : onClose} onShow={() => input.current?.focus()}>
      <KeyboardAvoidingView
        // Android 弹窗同样需要避让，否则底部对齐后会落到输入键盘后方。
        behavior="padding"
        style={[styles.overlay, keyboardVisible && styles.keyboardOverlay]}
      >
        <Pressable accessibilityLabel="关闭兑换弹窗" style={StyleSheet.absoluteFill} onPress={onClose} disabled={busy} />
        <View style={[styles.dialog, keyboardVisible && styles.keyboardDialog]}>
          <Text accessibilityRole="header" style={styles.title}>兑换钻石</Text>
          <View style={styles.row}>
            <Text style={[styles.balanceLabel, insufficient && styles.errorColor]}>{insufficient ? "竹子余额不足" : "竹子余额"}</Text>
            <View style={styles.inline}><Text style={styles.text}>{balance}</Text><WalletCurrencyIcon currency="bamboo" size={18} /></View>
          </View>
          <View style={[styles.inputRow, insufficient && styles.inputError]}>
            <View style={styles.inputWrap}>
              <TextInput
                ref={input}
                accessibilityLabel="输入竹子数量"
                inputMode="numeric"
                returnKeyType="done"
                onChangeText={(value) => {
                  if (/^\d*$/.test(value)) {
                    setQuantity(value);
                    setError("");
                  }
                }}
                maxLength={13}
                editable={!busy}
                value={quantity}
                style={styles.input}
              />
              {quantity.length === 0 ? (
                <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.placeholder]}>
                  <Text accessible={false} numberOfLines={1} style={[styles.text, styles.placeholderText]}>输入竹子数量</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.text}>{`x${EXCHANGE_STEP}`}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.text}>兑换钻石数量</Text>
            <View style={styles.inline}><Text style={styles.text}>{bambooAmount > 0 ? bambooAmount : 0}</Text><WalletCurrencyIcon currency="diamond" /></View>
          </View>
          {validationMessage || error ? <Text style={styles.error}>{validationMessage || error}</Text> : null}
          <View style={styles.buttons}>
            <Pressable accessibilityRole="button" onPress={onClose} disabled={busy} style={[styles.button, styles.cancel]}>
              <Text style={[styles.buttonText, styles.cancelText]}>取消</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={!canSubmit} onPress={confirmExchange} style={[styles.button, styles.confirm, !canSubmit && styles.disabled]}>
              <Text style={styles.buttonText}>{busy ? "兑换中…" : "确认兑换"}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "#000000B3", justifyContent: "center", alignItems: "center", paddingHorizontal: 24 },
  keyboardOverlay: { justifyContent: "flex-end" },
  keyboardDialog: { marginBottom: 32 },
  dialog: { width: "100%", maxWidth: 294, borderRadius: 12, padding: 16, gap: 12, backgroundColor: "#FFFFFF" },
  title: { textAlign: "center", color: "#303033", fontSize: 16, lineHeight: 24, fontWeight: "600", marginBottom: 8 },
  row: { minHeight: 24, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  text: { color: "#0D0D0F", fontSize: 14, lineHeight: 22 },
  balanceLabel: { color: "#656566", fontSize: 14, lineHeight: 22 },
  inputRow: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: "transparent", backgroundColor: "#F5F6F7", marginTop: -6, marginBottom: 6 },
  inputWrap: { flex: 1, minWidth: 0 },
  // 单行输入沿用原生行高，避免 iOS 数字与光标偏移。
  input: { minHeight: 44, paddingVertical: 0, color: "#0D0D0F", fontSize: 14, textAlignVertical: "center" },
  // 占位文案与右侧单位共用文本样式，避免原生中文 placeholder 基线偏移。
  placeholder: { justifyContent: "center" },
  placeholderText: { color: "#C8C8CC" },
  inputError: { borderColor: "#FE1F4C" },
  errorColor: { color: "#FE1F4C" },
  error: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
  buttons: { flexDirection: "row", gap: 12, marginTop: 16 },
  button: { flex: 1, minHeight: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  cancel: { borderWidth: 1, borderColor: "#FE1F4C" },
  confirm: { backgroundColor: "#FE1F4C" },
  disabled: { opacity: 0.55 },
  buttonText: { color: "#FFFFFF", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  cancelText: { color: "#FE1F4C" },
});
