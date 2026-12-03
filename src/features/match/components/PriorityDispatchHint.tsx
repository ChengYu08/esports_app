import { Flash12Filled } from "@fluentui/react-native-icons";
import { StyleSheet, Text, View } from "react-native";

export function PriorityDispatchHint({ preparing = false }: { preparing?: boolean }) {
  return (
    <View style={[styles.row, preparing && styles.preparing]}>
      <Flash12Filled color="#FF991F" />
      <Text style={styles.text}>{preparing ? "享受会员优先派单" : "会员优先派单中"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 },
  preparing: { alignSelf: "flex-end" },
  text: { color: "#FF991F", fontSize: 12, lineHeight: 18, fontWeight: "500" },
});
