import { Flash12Filled } from "@fluentui/react-native-icons";
import { StyleSheet, Text, View } from "react-native";

export function PriorityDispatchHint({ preparing = false }: { preparing?: boolean }) {
  return (
    <View style={[styles.row, preparing ? styles.preparing : styles.dispatching]}>
      <Flash12Filled color={preparing ? "#FF991F" : "#FFFFFF"} />
      <Text style={[styles.text, !preparing && styles.dispatchingText]}>
        {preparing ? "享受会员优先派单" : "会员优先派单中"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 },
  preparing: { alignSelf: "flex-end" },
  dispatching: { alignSelf: "center", backgroundColor: "#FF1744", borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  text: { color: "#FF991F", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  dispatchingText: { color: "#FFFFFF", fontSize: 10, lineHeight: 14 },
});
