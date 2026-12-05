import { StyleSheet, Text, TextInput, View } from "react-native";
import { filterSurchargeInput, isValidSurcharge } from "@/features/order/surcharge";

export function DispatchSurchargeField({ value, disabled, unit, onChange, required = false, compact = false }: {
  value: string;
  disabled?: boolean;
  unit: "人" | "单";
  onChange: (value: string) => void;
  required?: boolean;
  compact?: boolean;
}) {
  const invalid = value !== "" && !isValidSurcharge(value);
  const label = `加价（钻石 / ${unit}）`;
  return (
    <View style={styles.field}>
      <Text style={compact ? styles.compactLabel : styles.label}>{compact ? "加价" : label}</Text>
      <View style={compact && styles.inputRow}>
        <TextInput
          style={[styles.input, compact && styles.compactInput, invalid && styles.invalid, disabled && styles.disabled]}
          accessibilityLabel={label}
          accessibilityHint={compact ? "选填，有效金额为10～100万钻石，最多两位小数" : undefined}
          value={value}
          keyboardType="decimal-pad"
          placeholder={compact ? "选填" : required ? "10～100万" : "选填，10～100万"}
          placeholderTextColor="#979799"
          underlineColorAndroid={compact ? "transparent" : undefined}
          editable={!disabled}
          onChangeText={(text) => onChange(filterSurchargeInput(text))}
        />
        {compact ? <Text style={styles.unit} accessible={false}>钻石/{unit}</Text> : null}
      </View>
      {invalid ? <Text accessibilityRole="alert" style={styles.error}>请输入10～100万，最多两位小数</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexShrink: 1, minWidth: 0, gap: 6 },
  label: { color: "#0D0D0F", fontSize: 14, lineHeight: 20 },
  compactLabel: { color: "#656566", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  input: { height: 36, borderRadius: 8, borderWidth: 1, borderColor: "transparent", backgroundColor: "#F5F6F7", paddingHorizontal: 8, paddingVertical: 0, color: "#0D0D0F", fontSize: 14 },
  compactInput: { flex: 1, minWidth: 0, height: 28, borderRadius: 999, backgroundColor: "#F7F7F7", color: "#0A0A0A", fontSize: 12, fontWeight: "500", textAlign: "center" },
  unit: { fontSize: 12, lineHeight: 18, color: "#0A0A0A" },
  invalid: { borderColor: "#FE1F4C" },
  disabled: { opacity: 0.55 },
  error: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
});
