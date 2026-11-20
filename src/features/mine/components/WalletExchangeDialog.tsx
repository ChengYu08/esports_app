import { exchangeMockBamboo, MOCK_BAMBOO_PER_DIAMOND } from "@/features/gift/gift.mock";
import { useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { WalletCurrencyIcon } from "./WalletBalanceCard";

export function WalletExchangeDialog({ userId, balance, onClose, onSuccess }: {
  userId: string;
  balance: number;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState("");
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const input = useRef<TextInput>(null);
  const exchanged = useRef(false);
  const diamonds = Number(quantity);
  const insufficient = diamonds * MOCK_BAMBOO_PER_DIAMOND > balance;
  const invalid = !Number.isSafeInteger(diamonds) || diamonds <= 0;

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

  function confirmExchange() {
    if (exchanged.current || invalid || insufficient) {
      return;
    }
    try {
      exchanged.current = true;
      exchangeMockBamboo(userId, diamonds);
      onSuccess();
    } catch (cause) {
      exchanged.current = false;
      setError(cause instanceof Error ? cause.message : "兑换失败，请重试");
    }
  }

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} onShow={() => input.current?.focus()}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.overlay, keyboardVisible && styles.keyboardOverlay]}
      >
        <Pressable accessibilityLabel="关闭兑换弹窗" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.dialog, keyboardVisible && styles.keyboardDialog]}>
          <Text accessibilityRole="header" style={styles.title}>兑换钻石</Text>
          <View style={styles.row}>
            <Text style={[styles.balanceLabel, insufficient && styles.errorColor]}>{insufficient ? "竹子余额不足" : "竹子余额"}</Text>
            <View style={styles.inline}><Text style={styles.text}>{balance}</Text><WalletCurrencyIcon currency="bamboo" size={18} /></View>
          </View>
          <View style={[styles.inputRow, insufficient && styles.inputError]}>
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
              placeholder="输入竹子数量"
              placeholderTextColor="#C8C8CC"
              value={quantity}
              style={styles.input}
            />
            <Text style={styles.text}>×{MOCK_BAMBOO_PER_DIAMOND}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.text}>兑换钻石数量</Text>
            <View style={styles.inline}><Text style={styles.text}>{invalid ? 0 : diamonds}</Text><WalletCurrencyIcon currency="diamond" /></View>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.buttons}>
            <Pressable accessibilityRole="button" onPress={onClose} style={[styles.button, styles.cancel]}>
              <Text style={[styles.buttonText, styles.cancelText]}>取消</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={invalid || insufficient} onPress={confirmExchange} style={[styles.button, styles.confirm, insufficient && styles.disabled]}>
              <Text style={styles.buttonText}>确认兑换</Text>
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
  input: { flex: 1, paddingVertical: 8, color: "#0D0D0F", fontSize: 14, lineHeight: 22 },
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
