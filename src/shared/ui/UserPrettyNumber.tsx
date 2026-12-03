import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text } from "react-native";

/** 固定高度的靓号标签，不改变调用位置的行高。 */
export function UserPrettyNumber({ value }: { value: string | number }) {
  const number = String(value);
  const displayNumber = /^\d+$/.test(number) ? number.padStart(3, "0") : number;
  return (
    <LinearGradient colors={["#FE3666", "#FF6489"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.tag}>
      <Text numberOfLines={1} style={styles.text}>{`ID: ${displayNumber}`}</Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  tag: { height: 18, maxWidth: "100%", borderRadius: 9, borderWidth: 0.5, borderColor: "#FE866C", paddingHorizontal: 6, justifyContent: "center" },
  text: { color: "#FFFFFF", fontSize: 11, lineHeight: 14, fontWeight: "700" },
});
