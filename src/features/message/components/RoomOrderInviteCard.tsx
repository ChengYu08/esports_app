import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { channelRoomApi } from "@/features/channel/api/channel.api";
import { useRoomOrderGrabCount } from "@/features/channel/hooks/use-room-order-grab-count";
import { roomOrderPresentation } from "@/features/channel/room-order-status";
import { RoomOrderPaymentSheet } from "@/features/order/room-order-payment";
import { MatchBatchPaymentSheet } from "@/features/match/batch-payment";

export function RoomOrderInviteCard({ inviteId }: { inviteId: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const [now, setNow] = useState(() => Date.now());
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const query = useQuery({
    queryKey: ["room-order-invite", inviteId, userId],
    queryFn: () => channelRoomApi.orderInvite(inviteId, token!),
    enabled: !!token,
    refetchInterval: 15000,
  });
  const invite = query.data as (typeof query.data & { tradeStatus?: string; dispatchType?: string; matchStatus?: string }) | undefined;
  const state = invite ? roomOrderPresentation(invite, Math.max(0, now - query.dataUpdatedAt)) : null;
  const remaining = state?.remaining;
  const previousRemaining = useRef<number | null>(null);
  const refetchInvite = query.refetch;
  useEffect(() => {
    const previous = previousRemaining.current;
    previousRemaining.current = remaining ?? null;
    if (previous != null && previous > 0 && remaining === 0 && token) {
      refetchInvite();
    }
  }, [remaining, token, refetchInvite]);
  const isBuyer = Boolean(userId && String(invite?.buyerUserId) === String(userId));
  const paid = invite?.tradeStatus === "PAID" || invite?.inviteStatus === "PAID";
  const matchRequestNo = invite?.dispatchType === "MATCH" ? invite.quickMatchRequestNo : null;
  const canView = Boolean(userId && invite && (String(invite.buyerUserId) === String(userId) || String(invite.creatorUserId) === String(userId)));
  const grabCount = useRoomOrderGrabCount(matchRequestNo, invite?.matchStatus === "MATCHING", canView);
  const matchUsable = Boolean(isBuyer && matchRequestNo && invite?.tradeStatus !== "CLOSED" && invite?.tradeStatus !== "RECONCILING" && (state?.remaining == null || state.remaining > 0));
  const open = () => {
    if (!isBuyer || !invite) { return; }
    if (paid) {
      router.push({ pathname: "/(tabs)/order", params: { scope: "place" } });
      return;
    }
    if (matchUsable && matchRequestNo && invite.matchStatus === "MATCHING") {
      router.push({ pathname: "/match/matching/[requestNo]", params: { requestNo: matchRequestNo, ...(invite.expireTime ? { expireTime: invite.expireTime } : {}) } });
      return;
    }
    if (matchUsable && matchRequestNo && invite.matchStatus === "ORDERED" && invite.tradeStatus !== "PAID") {
      setBatchOpen(true);
      return;
    }
    if (invite.dispatchType !== "MATCH" && state?.payable) { setPaymentOpen(true); }
  };
  return (
    <Pressable style={styles.card} onPress={open}>
      <Text style={styles.title}>{state?.title ?? "订单邀请"}</Text>
      {state?.title === "订单待支付" && remaining != null ? <Text style={styles.label}>剩余 {String(Math.floor(remaining / 60)).padStart(2, "0")}:{String(remaining % 60).padStart(2, "0")}</Text> : null}
      {query.isError ? <Text style={styles.label}>订单加载失败</Text> : (
        <View style={styles.row}>
          <Text style={styles.label}>{invite?.dispatchType === "MATCH" ? "接单大神人数" : "合计"}</Text>
          <Text style={styles.amount}>{invite?.dispatchType === "MATCH" ? grabCount ?? "--" : invite?.totalAmount ?? "--"}</Text>
        </View>
      )}
      {matchUsable && invite?.matchStatus === "MATCHING" ? <Text style={styles.action}>查看派单进度</Text> : null}
      {isBuyer && invite?.dispatchType !== "MATCH" && state?.payable ? <Text style={styles.action}>查看并支付</Text> : null}
      {isBuyer && (paid || (matchUsable && invite?.matchStatus === "ORDERED")) ? <Text style={styles.action}>{paid ? "查看订单" : "查看并支付"}</Text> : null}
      {paymentOpen ? <RoomOrderPaymentSheet inviteId={inviteId} onClose={() => { setPaymentOpen(false); query.refetch(); }} /> : null}
      {batchOpen && matchRequestNo ? <MatchBatchPaymentSheet requestNo={matchRequestNo} onClose={() => { setBatchOpen(false); query.refetch(); }} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: 275, padding: 12, gap: 8, backgroundColor: "#fff", borderRadius: 8 },
  title: { fontSize: 14, fontWeight: "500", color: "#0D0D0F" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { color: "#656566", fontSize: 12 },
  amount: { color: "#FE1F4C", fontSize: 18, fontWeight: "700" },
  action: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
});
