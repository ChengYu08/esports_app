import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionActivityRing } from "@/shared/motion/MotionActivityRing";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { layout } from "@/shared/theme/tokens";

export function MatchTabButton({
  onPress,
  label = "匹配",
  disabled = false,
  busy = false,
  idle = false,
}: { onPress: () => void; label?: string; disabled?: boolean; busy?: boolean; idle?: boolean }) {
  const [trigger, setTrigger] = useState(0);
  const unavailable = disabled || busy;
  const handlePress = () => {
    if (unavailable) {
      return;
    }
    setTrigger((value) => value + 1);
    onPress();
  };
  return (
    <View style={styles.slot} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label === "匹配" ? "匹配圈内大神" : label}
        accessibilityState={{ disabled: unavailable, busy }}
        disabled={unavailable}
        feedback="button"
        haptic="selection"
        style={styles.hit}
        onPress={handlePress}
      >
        {idle || busy ? <View pointerEvents="none" style={styles.ringTrack} /> : null}
        <MotionActivityRing active={busy} idle={idle} trigger={trigger} size={64} color="#FF315A" />
        <View style={[styles.circle, disabled && !busy && styles.disabled]}>
          <Text style={styles.label}>
            {label === "开始匹配" ? "开始\n匹配" : label}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1, height: layout.tabBarHeight, alignItems: "center", justifyContent: "flex-end" },
  hit: { width: 71, height: 60, alignItems: "center", justifyContent: "center" },
  ringTrack: {
    position: "absolute",
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: "#FFE1E8",
  },
  circle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#FF315A",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: "#FFF",
    boxShadow: "0px 3px 10px rgba(255,49,90,0.2)",
  },
  disabled: { opacity: 0.55 },
  label: {
    width: "100%",
    fontSize: 12,
    lineHeight: 15,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    color: "#FFF",
    fontWeight: "700",
  },
});
