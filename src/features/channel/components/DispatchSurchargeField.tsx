import { StyleSheet, Text, TextInput, View } from "react-native";
import { filterSurchargeInput, isValidSurcharge } from "@/features/order/surcharge";

export function DispatchSurchargeField({ value, disabled, unit, onChange, required = false }: {
  value: string;
  disabled?: boolean;
  unit: "人" | "单";
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const invalid = value !== "" && !isValidSurcharge(value);
  const label = `加价（钻石 / ${unit}）`;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, invalid && styles.invalid, disabled && styles.disabled]}
        accessibilityLabel={label}
        value={value}
        keyboardType="decimal-pad"
        placeholder={required ? "10～100万" : "选填，10～100万"}
        placeholderTextColor="#979799"
        editable={!disabled}
        onChangeText={(text) => onChange(filterSurchargeInput(text))}
      />
      {invalid ? <Text accessibilityRole="alert" style={styles.error}>请输入10～100万，最多两位小数</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexShrink: 1, minWidth: 0, gap: 6 },
  label: { color: "#0D0D0F", fontSize: 14, lineHeight: 20 },
  input: { height: 36, borderRadius: 8, borderWidth: 1, borderColor: "transparent", backgroundColor: "#F5F6F7", paddingHorizontal: 8, paddingVertical: 0, color: "#0D0D0F", fontSize: 14 },
  invalid: { borderColor: "#FE1F4C" },
  disabled: { opacity: 0.55 },
  error: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
});
