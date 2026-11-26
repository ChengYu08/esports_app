import { router, useLocalSearchParams } from "expo-router";
import { useAuthStore } from "@esports/auth";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import type { TransferTask } from "@/features/order/order-transfer.api";
import { formatOrderTime } from "@/features/order/order-detail-format";
import { parseServerDateTime } from "@/shared/time/server-date";

export default function TransferTaskDetail() {
  const { transferId, roundId, taskStatus } = useLocalSearchParams<{ transferId: string; roundId: string; taskStatus: string }>();
  const userId = useAuthStore((state) => state.user?.id);
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const data = queryClient.getQueryData<InfiniteData<{ items: TransferTask[] }>>(["orders", "transfer", userId]);
  const task = data?.pages.flatMap((page) => page.items).find((item) =>
    item.transferId === transferId && item.roundId === roundId && item.taskStatus === taskStatus);
  const rows = task ? [
    ["订单号", task.orderNo || task.orderId],
    ["订单来源", task.roundType === "DESIGNATED" ? "客服派单" : "转让单"],
    ["任务状态", task.taskStatus === "REJECTED" ? "已拒绝" : now >= parseServerDateTime(task.expireTime) ? "已超时" : "待接单"],
    ["老板", task.buyerNickname || "老板"],
    ["游戏", task.gameName || "-"],
    ["服务", task.orderTitle || "-"],
    ["单价", task.price == null ? "-" : `${task.price}钻石/${task.billingUnitName || "小时"}`],
    ["数量", task.quantity == null ? "-" : `${task.quantity}${task.billingUnitName || "小时"}`],
    ["总价", task.totalPrice == null ? "-" : `${task.totalPrice}钻石`],
    ["发布时间", formatOrderTime(task.publishTime)],
    ["截止时间", formatOrderTime(task.expireTime)],
    ["备注", task.remark || "-"],
  ] : [];
  return <View style={styles.screen}>
    <ScreenHeader title="转单详情" onBack={() => router.back()} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
    <ScrollView contentContainerStyle={styles.content}>
      {task ? rows.map(([label, value]) => <View key={label} style={styles.row}>
        <Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text>
      </View>) : <Text style={styles.empty}>任务信息已失效，请返回列表刷新</Text>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F7" },
  content: { margin: 12, padding: 16, borderRadius: 12, backgroundColor: "#FFF", gap: 16 },
  row: { flexDirection: "row", gap: 16 },
  label: { color: "#888", fontSize: 14, width: 64 },
  value: { flex: 1, color: "#171717", fontSize: 14 },
  empty: { color: "#888", textAlign: "center", padding: 20 },
});
