import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { StyleSheet, Text, View } from "react-native";
import { channelRoomApi } from "@/features/channel/api/channel.api";

export function RoomOrderInviteCard({ inviteId }: { inviteId: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const query = useQuery({
    queryKey: ["room-order-invite", inviteId, userId],
    queryFn: () => channelRoomApi.orderInvite(inviteId, token!),
    enabled: !!token,
    refetchInterval: 15000,
  });
  const invite = query.data as (typeof query.data & { tradeStatus?: string; dispatchType?: string; matchStatus?: string }) | undefined;
  const paid = invite?.inviteStatus === "PAID" || invite?.tradeStatus === "PAID";
  const title = !invite ? "订单邀请" : paid ? "订单已支付" :
    invite.inviteStatus === "CANCELLED" ? "派单已取消" :
    invite.inviteStatus === "EXPIRED" || invite.inviteStatus === "INVALIDATED" ? "派单已失效" :
    invite.dispatchType === "MATCH" && invite.matchStatus === "MATCHING" ? "订单派单中…" : "订单待支付";
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      {query.isError ? <Text style={styles.label}>订单加载失败</Text> : (
        <View style={styles.row}>
          <Text style={styles.label}>合计</Text>
          <Text style={styles.amount}>{invite?.totalAmount ?? "--"} 星钻</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: 275, padding: 12, gap: 8, backgroundColor: "#fff", borderRadius: 8 },
  title: { fontSize: 14, fontWeight: "500", color: "#0D0D0F" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { color: "#656566", fontSize: 12 },
  amount: { color: "#FE1F4C", fontSize: 18, fontWeight: "700" },
});
