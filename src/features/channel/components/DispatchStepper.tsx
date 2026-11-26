import { Add16Regular, Subtract16Regular } from "@fluentui/react-native-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

type DispatchStepperProps = {
  value: number;
  min?: number;
  max?: number;
  /** 创建订单中/结果待确认时整体禁用 */
  disabled?: boolean;
  onChange: (value: number) => void;
};

/** 代客下单的胶囊步进器：减号 | 数值 | 加号，底 #F7F7F7 圆角胶囊 */
export function DispatchStepper({ value, min = 1, max = 24, disabled, onChange }: DispatchStepperProps) {
  const canDecrease = !disabled && value > min;
  const canIncrease = !disabled && value < max;
  return <View style={styles.stepper}>
    <Pressable accessibilityRole="button" accessibilityLabel="减少数量" disabled={!canDecrease} hitSlop={8} onPress={() => { if (canDecrease) { onChange(value - 1); } }} style={styles.side}>
      <Subtract16Regular color="#0A0A0A" width={16} height={16} style={!canDecrease && styles.iconDisabled} />
    </Pressable>
    <View style={styles.divider} />
    <View style={styles.number}><Text style={styles.numberText}>{value}</Text></View>
    <View style={styles.divider} />
    <Pressable accessibilityRole="button" accessibilityLabel="增加数量" disabled={!canIncrease} hitSlop={8} onPress={() => { if (canIncrease) { onChange(value + 1); } }} style={styles.side}>
      <Add16Regular color="#0A0A0A" width={16} height={16} style={!canIncrease && styles.iconDisabled} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  stepper: { height: 28, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderRadius: 999, backgroundColor: "#F7F7F7" },
  side: { width: 32, height: 28, alignItems: "center", justifyContent: "center" },
  iconDisabled: { opacity: 0.3 },
  divider: { width: StyleSheet.hairlineWidth, height: 12, backgroundColor: "#E9E9EB" },
  number: { width: 40, height: 28, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  numberText: { fontSize: 12, lineHeight: 22, fontWeight: "500", color: "#0A0A0A", textAlign: "center" },
});
