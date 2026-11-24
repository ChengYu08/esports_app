import { Pressable, StyleSheet, Text, View } from "react-native";
import { TRANSFER_STATUS_LABELS, transferApplicationRows, type OrderTransferInfo } from "../order-transfer";

export function OrderTransferInfoBlock({ info, onReselectTeam }: { info: OrderTransferInfo; onReselectTeam?: () => void }) {
  const rows = transferApplicationRows(info);
  return (
    <View style={styles.block}>
      <Text style={styles.title}>{info.transferInOrder ? "转入订单" : "转单信息"}</Text>
      <Text style={styles.value}>{info.viewerTransferredOut ? "已转出 · " : ""}{TRANSFER_STATUS_LABELS[info.status]}</Text>
      {info.companions?.map((person) => (
        <Text key={person.userId} style={styles.value}>
          {person.current ? "当前主陪" : "已转出"} · {person.nickname || `陪玩 ${person.userId}`}
        </Text>
      ))}
      {rows.length ? (
        <View style={styles.application}>
          <Text style={styles.title}>我的转单申请</Text>
          {rows.map(({ label, value }) => <Text key={label} style={styles.value}>{label} · {value}</Text>)}
        </View>
      ) : null}
      {onReselectTeam ? (
        <Pressable accessibilityRole="button" onPress={onReselectTeam} style={styles.button}>
          <Text style={styles.buttonText}>选择共同服务陪玩</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { padding: 16, borderRadius: 12, backgroundColor: "#FFF", gap: 6 },
  application: { marginTop: 6, gap: 6 },
  title: { color: "#1A1A1A", fontSize: 14, fontWeight: "600" },
  value: { color: "#626262", fontSize: 13 },
  button: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
  buttonText: { color: "#DF1744", fontWeight: "500" },
});
