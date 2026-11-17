import { Dismiss24Regular } from "@fluentui/react-native-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheet } from "@/shared/ui/BottomSheet";

export type ExamResultValue = { result: "PASS" | "FAIL"; remark: string };
type Props = { visible: boolean; busy: boolean; onClose: () => void; onSubmit: (value: ExamResultValue) => void };
export function ExamResultSheet({ visible, busy, onClose, onSubmit }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [result, setResult] = useState<"PASS" | "FAIL" | null>(null);
  const [remark, setRemark] = useState("");
  const canSubmit = result !== null && remark.trim().length > 0 && !busy;
  const submit = () => {
    if (!canSubmit || result === null) {
      return;
    }
    onSubmit({ result, remark: remark.trim() });
  };
  return <BottomSheet visible={visible} onClose={onClose} dismissOnBackdropPress={!busy} keyboardAvoiding contentStyle={[styles.sheet, { height: Math.min(690, height - insets.top), paddingBottom: Math.max(insets.bottom, 16) }]}>
    <View style={styles.header}><Text style={styles.title}>考核结果</Text><Pressable accessibilityRole="button" accessibilityLabel="关闭" disabled={busy} onPress={onClose} hitSlop={8}><Dismiss24Regular color="#999999" width={24} height={24} /></Pressable></View>
    <View style={styles.body}>{(["PASS", "FAIL"] as const).map((value) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: result === value }} key={value} disabled={busy} onPress={() => setResult(value)} style={styles.radioRow}><Text style={styles.radioLabel}>{value === "PASS" ? "考核通过" : "考核不通过"}</Text><View style={[styles.radio, result === value && styles.radioSelected]}>{result === value ? <View style={styles.radioDot} /> : null}</View></Pressable>)}
      <View style={styles.remarkArea}><Text style={styles.label}>考核备注 <Text style={styles.required}>*</Text></Text><View style={styles.inputWrap}><TextInput accessibilityLabel="考核备注" value={remark} onChangeText={setRemark} editable={!busy} maxLength={200} multiline placeholder="请输入考核备注，仅考生可见" placeholderTextColor="#ABABAD" cursorColor="#FE1F4C" style={styles.input} /><Text style={styles.count}>{remark.length}/200</Text></View></View>
    </View><View style={styles.footer}><Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={styles.cancel}><Text style={styles.cancelText}>取消</Text></Pressable><Pressable accessibilityRole="button" accessibilityState={{ disabled: !canSubmit, busy }} disabled={!canSubmit} onPress={submit} style={[styles.submit, !canSubmit && styles.disabled]}><Text style={styles.submitText}>{busy ? "提交中…" : "提交"}</Text></Pressable></View>
  </BottomSheet>;
}
const styles = StyleSheet.create({
  sheet: { backgroundColor: "#FFFFFF", borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: "hidden" },
  header: { height: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "500", color: "#0A0A0A" }, body: { flex: 1 },
  radioRow: { height: 54, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 0.5, borderBottomColor: "#E9E9EB" },
  radioLabel: { color: "#0D0D0F", fontSize: 14, lineHeight: 22 }, radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#CCCCCC", alignItems: "center", justifyContent: "center" }, radioSelected: { borderColor: "#FE1F4C" }, radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#FE1F4C" },
  remarkArea: { padding: 16, gap: 8 }, label: { color: "#656566", fontSize: 12, lineHeight: 18, fontWeight: "500" }, required: { color: "#FE1F4C" }, inputWrap: { height: 120, backgroundColor: "#F5F6F7", borderRadius: 8, paddingHorizontal: 16, paddingTop: 12 }, input: { flex: 1, fontSize: 14, lineHeight: 22, color: "#0D0D0F", textAlignVertical: "top", padding: 0 }, count: { fontSize: 12, lineHeight: 18, color: "#ABABAD", textAlign: "right", paddingBottom: 8 },
  footer: { paddingTop: 8, paddingHorizontal: 16, flexDirection: "row", gap: 12 }, cancel: { flex: 1, height: 42, borderWidth: 1, borderColor: "#E9E9EB", borderRadius: 8, justifyContent: "center", alignItems: "center" }, cancelText: { color: "#0D0D0F", fontSize: 14, fontWeight: "500" }, submit: { flex: 1, height: 42, borderRadius: 8, backgroundColor: "#FE1F4C", justifyContent: "center", alignItems: "center" }, disabled: { opacity: 0.5 }, submitText: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
});
