import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { RoomOrderPaymentSheet } from "@/features/order/room-order-payment";
import { MatchBatchPaymentSheet } from "@/features/match/batch-payment";
import { useRoomOrderGrabCount } from "../hooks/use-room-order-grab-count";
import { roomOrderPresentation } from "../room-order-status";
import { channelRoomApi, type ChannelOrderInvite } from "../api/channel.api";

/** 房间其他成员没有邀请详情权限，仅展示公屏消息中的公开摘要。 */
export function RoomOrderPublicNotice({ summary }: { summary?: string }) {
  return <View style={styles.card}><View style={styles.icon}><Text style={styles.iconText}>¥</Text></View><View style={styles.content}><Text style={styles.title}>代客下单邀请</Text>{summary ? <Text style={styles.amount}>{summary}</Text> : null}</View></View>;
}

/** 房内订单邀请状态。 */
export function RoomOrderNoticeCard({ invite: initialInvite }: { invite: ChannelOrderInvite }) {
  const userId = useAuthStore((state) => state.user?.id);
  const token = useAuthStore((state) => state.accessToken);
  const canView = Boolean(userId && (String(userId) === String(initialInvite.buyerUserId) || String(userId) === String(initialInvite.creatorUserId)));
  const query = useQuery({ queryKey: ["room-order-invite", String(initialInvite.inviteId), userId], queryFn: () => channelRoomApi.orderInvite(String(initialInvite.inviteId), token!), enabled: Boolean(token && canView), staleTime: 10000 });
  const invite = query.data ?? initialInvite;
  const [visible, setVisible] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (["PAID", "CLOSED", "RECONCILING"].includes(invite.tradeStatus ?? "") || ["PAID", "CANCELLED", "EXPIRED", "INVALIDATED"].includes(invite.inviteStatus ?? "") && invite.dispatchType !== "MATCH") {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [invite.tradeStatus, invite.inviteStatus, invite.dispatchType]);
  const paid = invite.tradeStatus === "PAID" || invite.inviteStatus === "PAID";
  const invalid = ["EXPIRED", "INVALIDATED", "CANCELLED"].includes(invite.inviteStatus ?? "");
  const state = roomOrderPresentation(invite, query.data ? Math.max(0, now - query.dataUpdatedAt) : 0);
  const previousRemaining = useRef<number | null>(null);
  const refetchInvite = query.refetch;
  useEffect(() => {
    const previous = previousRemaining.current;
    previousRemaining.current = state.remaining;
    if (previous != null && previous > 0 && state.remaining === 0 && canView && token) {
      refetchInvite();
    }
  }, [state.remaining, canView, token, refetchInvite]);
  const title = state.title;
  const isBuyer = Boolean(userId && String(userId) === String(invite.buyerUserId));
  const requestNo = invite.dispatchType === "MATCH" ? invite.quickMatchRequestNo : null;
  const grabCount = useRoomOrderGrabCount(requestNo, invite.matchStatus === "MATCHING", canView);
  const matching = Boolean(requestNo && invite.matchStatus === "MATCHING" && !paid && invite.tradeStatus !== "CLOSED" && invite.tradeStatus !== "RECONCILING" && (state.remaining == null || state.remaining > 0));
  const matchPayable = invite.dispatchType === "MATCH" && invite.inviteStatus === "CONVERTED" && (invite.tradeStatus === "NOT_CREATED" || invite.tradeStatus === "PENDING_PAY");
  const matchInvalid = invite.inviteStatus === "INVALIDATED" || (invite.inviteStatus === "EXPIRED" && !(invite.dispatchType === "MATCH" && ["MATCHING", "ORDERED"].includes(invite.matchStatus ?? "") && invite.tradeStatus !== "CLOSED"));
  const showMatchingCountdown = invite.dispatchType === "MATCH" && invite.matchStatus === "MATCHING" && !matchInvalid && !matchPayable;
  const showCountdown = !paid && !matchInvalid && !["CANCELLED", "EXPIRED"].includes(invite.matchStatus ?? "") && invite.tradeStatus !== "CLOSED" && state.remaining != null && state.remaining > 0 && (showMatchingCountdown || matchPayable || state.payable);
  const countdown = state.remaining == null ? "" : `${String(Math.floor(state.remaining / 60)).padStart(2, "0")}:${String(state.remaining % 60).padStart(2, "0")}`;
  const canOpen = isBuyer && !paid && !invalid && invite.dispatchType !== "MATCH" && state.payable;
  const openMatch = () => { if (requestNo) { router.push({ pathname: "/match/matching/[requestNo]", params: { requestNo, ...(invite.expireTime ? { expireTime: invite.expireTime } : {}) } }); } };
  return <View style={styles.card}><View style={styles.icon}><Text style={styles.iconText}>¥</Text></View><View style={styles.content}><Text style={styles.title}>{title}</Text>{showCountdown ? <Text style={styles.amount}>倒计时 {countdown}</Text> : null}{invite.dispatchType === "MATCH" ? <View style={styles.priceRow}><Text style={styles.amount}>接单大神人数</Text><Text style={styles.price}>{grabCount ?? "--"}</Text></View> : invite.dispatchType === "DESIGNATED" ? <View style={styles.priceRow}><Text style={styles.amount}>合计</Text><Text style={styles.price}>{invite.totalAmount ?? "--"}</Text></View> : null}</View>{isBuyer && matching ? <Pressable onPress={openMatch} style={styles.button}><Text style={styles.buttonText}>查看派单进度</Text></Pressable> : canOpen ? <Pressable onPress={() => setVisible(true)} style={styles.button}><Text style={styles.buttonText}>查看并支付</Text></Pressable> : isBuyer && requestNo && invite.matchStatus === "ORDERED" && !paid && invite.tradeStatus !== "CLOSED" && invite.tradeStatus !== "RECONCILING" && (state.remaining == null || state.remaining > 0) ? <Pressable onPress={() => setBatchOpen(true)} style={styles.button}><Text style={styles.buttonText}>查看并支付</Text></Pressable> : isBuyer && paid ? <Pressable onPress={() => router.push({ pathname: "/(tabs)/order", params: { scope: "place" } })} style={styles.button}><Text style={styles.buttonText}>查看订单</Text></Pressable> : null}{visible ? <RoomOrderPaymentSheet inviteId={String(invite.inviteId)} onClose={() => { setVisible(false); query.refetch(); }} /> : null}{batchOpen && requestNo ? <MatchBatchPaymentSheet requestNo={requestNo} onClose={() => { setBatchOpen(false); query.refetch(); }} /> : null}</View>;
}
const styles = StyleSheet.create({ card: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 8, padding: 12, minHeight: 64 }, icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#FFF5F7", alignItems: "center", justifyContent: "center" }, iconText: { color: "#FE1F4C", fontWeight: "600", fontSize: 18 }, content: { flex: 1, gap: 4 }, title: { color: "#fff", fontSize: 14, fontWeight: "600" }, amount: { color: "rgba(255,255,255,0.6)", fontSize: 12 }, button: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: "#FE1F4C" }, buttonText: { color: "white", fontSize: 12 }, priceRow: { flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" }, price: { color: "#FE1F4C", fontSize: 12, fontWeight: "500" } });
