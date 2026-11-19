import { StyleSheet, Text, View } from "react-native";
import type { ChannelOrderInvite } from "../api/channel.api";

/** 房内订单邀请状态。 */
export function RoomOrderNoticeCard({ invite }: { invite: ChannelOrderInvite }) {
  const paid = invite.tradeStatus === "PAID" || invite.inviteStatus === "PAID";
  const invalid = ["EXPIRED", "INVALIDATED", "CANCELLED"].includes(invite.inviteStatus ?? "");
  const title = paid ? "订单已支付" : invalid ? "订单已失效" : invite.dispatchType === "MATCH" && invite.inviteStatus !== "CONVERTED" ? "派单匹配中" : "订单待支付";
  return <View style={styles.card}><View style={styles.icon}><Text style={styles.iconText}>¥</Text></View><View style={styles.content}><Text style={styles.title}>{title}</Text>{invite.totalAmount != null ? <Text style={styles.amount}>合计 {invite.totalAmount} 星钻</Text> : null}</View></View>;
}
const styles = StyleSheet.create({ card: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 8, padding: 12, minHeight: 64 }, icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#FFF5F7", alignItems: "center", justifyContent: "center" }, iconText: { color: "#FE1F4C", fontWeight: "600", fontSize: 18 }, content: { flex: 1, gap: 4 }, title: { color: "#fff", fontSize: 14, fontWeight: "600" }, amount: { color: "rgba(255,255,255,0.6)", fontSize: 12 } });
