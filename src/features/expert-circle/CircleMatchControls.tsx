import { Image, type ImageSource } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { MotionChoice } from "@/shared/motion/MotionChoice";
import { MotionText } from "@/shared/motion/MotionText";

export function FieldLabel({
  label,
  required,
}: {
  label: string;
  required?: boolean;
}) {
  return (
    <View style={styles.labelCol}>
      <Text style={styles.label}>
        {label}
        {required ? <Text style={styles.required}> *</Text> : null}
      </Text>
    </View>
  );
}
export function MatchOptionChip({
  label,
  selected,
  onPress,
  icon,
  iconFallback,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: ImageSource;
  iconFallback?: boolean;
}) {
  return (
    <MotionChoice
      selected={selected}
      inactiveColor="#F3F5F8"
      inactiveBorderColor="#EBEDF2"
      activeColor="#E6F9F3"
      activeBorderColor="#8CDACB"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.option}
    >
      {icon ? (
        <Image source={icon} style={styles.icon} />
      ) : iconFallback ? (
        <View style={styles.iconFallback}>
          <Text style={styles.initial}>{label.slice(0, 1)}</Text>
        </View>
      ) : null}
      <Text style={[styles.optionText, selected && styles.selectedText]}>
        {label}
      </Text>
    </MotionChoice>
  );
}
export const MatchGameOptionChip = MatchOptionChip;
export function MatchClubSelectChip(props: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  return <MatchOptionChip {...props} label={`${props.label}  ▾`} />;
}
export function MatchStepper({
  value,
  min = 1,
  onChange,
}: {
  value: number;
  min?: number;
  onChange: (value: number) => void;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="减少数量"
        disabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
        style={styles.step}
      >
        <Text style={[styles.symbol, value <= min && styles.disabled]}>−</Text>
      </Pressable>
      <MotionText motionKey={value} style={styles.quantity}>{value}</MotionText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="增加数量"
        onPress={() => onChange(value + 1)}
        style={styles.step}
      >
        <Text style={styles.symbol}>+</Text>
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({
  labelCol: { width: 60, paddingVertical: 8 },
  label: { fontSize: 12, color: "#575D6D" },
  required: { color: "#FE4267" },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 33,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#F3F5F8",
    borderWidth: 1,
    borderColor: "#EBEDF2",
    borderRadius: 7,
    maxWidth: "100%",
  },
  selected: { backgroundColor: "#E6F9F3", borderColor: "#8CDACB" },
  optionText: { fontSize: 12, color: "#858B99", flexShrink: 1 },
  selectedText: { color: "#159F86", fontWeight: "500" },
  icon: { width: 22, height: 22, borderRadius: 5 },
  iconFallback: {
    width: 22,
    height: 22,
    borderRadius: 5,
    backgroundColor: "#E2EBE8",
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { color: "#68A495", fontSize: 11 },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: "#F3F5F8",
    height: 34,
  },
  step: {
    width: 36,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  symbol: { fontSize: 19, color: "#636A78" },
  disabled: { opacity: 0.3 },
  quantity: {
    minWidth: 30,
    textAlign: "center",
    color: "#343A45",
    fontSize: 13,
  },
});
