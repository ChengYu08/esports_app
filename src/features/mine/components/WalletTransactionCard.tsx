import { getDDinProStyle } from "@/shared/theme/typography";
import { StyleSheet, Text, View } from "react-native";

export type WalletTransaction = {
  id: string;
  amount: number | null;
  type: string;
  sourceInfo?: string;
  balanceAfter?: number | string | null;
  orderId?: string;
  timestamp: string;
};

export function WalletTransactionCard({ entry, unit }: { entry: WalletTransaction; unit: "钻石" | "竹子" }) {
  const { amount } = entry;
  const amountColor = amount !== null && amount >= 0 ? styles.positive : styles.negative;
  const amountText = amount === null ? "--" : `${amount > 0 ? "+" : ""}${amount}`;
  return (
    <View style={styles.card}>
      <View style={styles.section}>
        <View style={styles.row}>
          <Text style={styles.label}>金额变化</Text>
          <View style={styles.amountGroup}>
            <Text style={[styles.amount, amountColor]}>{amountText}</Text>
            <Text style={[styles.unit, amountColor]}>{unit}</Text>
          </View>
        </View>
        {entry.balanceAfter != null ? <LedgerRow label={`剩余${unit}`} value={String(entry.balanceAfter)} /> : null}
        <LedgerRow label="类型" value={entry.type} />
        <LedgerRow label="来源信息" value={entry.sourceInfo || "-"} />
      </View>
      <View style={styles.divider} />
      <View style={styles.section}>
        {entry.orderId ? <LedgerRow label="订单ID" value={entry.orderId} /> : null}
        <LedgerRow label="流水时间" value={entry.timestamp} />
      </View>
    </View>
  );
}

function LedgerRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} selectable>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 13, gap: 11 },
  section: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 22 },
  label: { flexShrink: 1, color: "#7F7F80", fontSize: 12, lineHeight: 18 },
  value: { flex: 1, color: "#0D0D0F", fontSize: 12, lineHeight: 18, textAlign: "right" },
  amountGroup: { flex: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "baseline", gap: 4 },
  amount: { fontSize: 20, lineHeight: 24, ...getDDinProStyle(600) },
  unit: { fontSize: 12, lineHeight: 18 },
  positive: { color: "#FE1F4C" },
  negative: { color: "#14A357" },
  divider: { height: 0.5, backgroundColor: "#E9E9EB" },
});
