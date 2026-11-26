import { HeadphonesRegular } from "@fluentui/react-native-icons";
import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { afterSaleCardRows } from "@/features/order/after-sale-card";
import type { AfterSaleCardMessage, OrderNotifyCardMessage } from "../chat-message";

export type TransferManageTarget = Pick<OrderNotifyCardMessage, "orderId" | "orderNo">;

export const AfterSaleOrderCard = memo(function AfterSaleOrderCard({ item, onOpenManage }: {
  item: AfterSaleCardMessage;
  onOpenManage?: (target: TransferManageTarget) => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <HeadphonesRegular color="#FE1F4C" width={18} height={18} />
        </View>
        <Text style={styles.title}>{item.title}</Text>
      </View>
      <View style={styles.rows}>
        {afterSaleCardRows(item.payload).map((row) => (
          <View key={row.label} style={styles.row}>
            <Text style={styles.label}>{row.label}：</Text>
            <Text numberOfLines={row.label === "备注" ? 2 : undefined} style={styles.value}>{row.value}</Text>
          </View>
        ))}
      </View>
      {!item.isMine && item.payload.orderNo && onOpenManage ? (
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => onOpenManage({
          orderId: item.payload.orderId == null ? undefined : String(item.payload.orderId),
          orderNo: item.payload.orderNo,
        })}>
          <Text style={styles.buttonText}>去俱乐部后台处理</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { width: 260, maxWidth: "100%", padding: 12, borderRadius: 12, backgroundColor: "#F5F5F5", borderWidth: StyleSheet.hairlineWidth, borderColor: "#E7E7E7", gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  icon: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#FFE6EB", alignItems: "center", justifyContent: "center" },
  title: { flex: 1, color: "#111", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  rows: { gap: 4 },
  row: { flexDirection: "row", alignItems: "flex-start" },
  label: { width: 48, color: "#888", fontSize: 11, lineHeight: 16 },
  value: { flex: 1, color: "#555", fontSize: 11, lineHeight: 16 },
  button: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
  buttonText: { color: "#DF1744", fontSize: 14, fontWeight: "600" },
});
