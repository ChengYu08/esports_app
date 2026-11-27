import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { RoomOrderPaymentSheet } from "@/features/order/room-order-payment";
import { MatchBatchPaymentSheet } from "@/features/match/batch-payment";
import { cancelQuickMatch, fetchDispatchActiveQuickMatch, fetchQuickMatchGrabList } from "@/features/match/api/match.api";
import { isQuickMatchActive } from "@/features/match/api/match.types";
import { showSuccessToast, showToast } from "@/shared/ui/app-toast";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { useRoomOrderGrabCount } from "../hooks/use-room-order-grab-count";
import { canViewRoomOrder } from "../room-order-visibility";
import { roomOrderPresentation } from "../room-order-status";
import { channelRoomApi, type ChannelOrderInvite } from "../api/channel.api";

/** 邀请是否处于接待可手动取消的状态：未支付且非终态；快速匹配走匹配流程取消，不在气泡取消 */
function isRoomOrderCancellable(invite: ChannelOrderInvite) {
  if (invite.dispatchType === "MATCH" || ["PAID", "CLOSED", "RECONCILING"].includes(invite.tradeStatus ?? "")) {
    return false;
  }
  return ["WAITING_CONFIRM", "CONVERTED"].includes(invite.inviteStatus ?? "");
}

/** 房间其他成员没有邀请详情权限，仅展示公屏消息中的公开摘要；
    接待/联盟管理（canDispatchOrder）可在摘要气泡上直接取消订单（取消后按钮消失，卡片随房间轮询刷新） */
export function RoomOrderPublicNotice({ summary, canCancelOrder, orderInviteId, token }: { summary?: string; canCancelOrder?: boolean; orderInviteId?: string | number; token?: string | null }) {
  const [cancelled, setCancelled] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  async function handleCancelOrder() {
    if (cancelling || !orderInviteId || !token) {
      return;
    }
    const confirmed = await useAppConfirm.getState().confirm({
      title: "取消订单",
      message: "确定取消这笔代客订单吗？取消后客户将无法再支付。",
      messageAlign: "center",
      confirmText: "取消订单",
      cancelText: "暂不取消",
    });
    if (!confirmed) {
      return;
    }
    setCancelling(true);
    try {
      await channelRoomApi.cancelOrderInvite(String(orderInviteId), token);
      showSuccessToast("订单已取消");
      setCancelled(true);
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "取消订单失败，请稍后重试");
    } finally {
      setCancelling(false);
    }
  }
  return <View style={styles.card}><View style={styles.icon}><Text style={styles.iconText}>¥</Text></View><View style={styles.content}><Text style={styles.title}>代客下单邀请</Text>{summary ? <Text style={styles.amount}>{summary}</Text> : null}</View>{canCancelOrder && orderInviteId != null && !cancelled ? <Pressable accessibilityRole="button" accessibilityLabel="取消订单" disabled={cancelling} style={[styles.cancelButton, cancelling && styles.cancelButtonBusy]} onPress={handleCancelOrder}><Text style={styles.cancelButtonText}>取消订单</Text></Pressable> : null}</View>;
}

/** 房内订单邀请状态。 */
export function RoomOrderNoticeCard({ invite: initialInvite, canCancelOrder }: { invite: ChannelOrderInvite; canCancelOrder?: boolean }) {
  const userId = useAuthStore((state) => state.user?.id);
  const token = useAuthStore((state) => state.accessToken);
  const canView = canViewRoomOrder(initialInvite, userId);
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
  // 接待/联盟管理取消订单：气泡右侧按钮，确认后调取消接口；买家操作按钮不受影响，两者可并存
  const canCancelHere = Boolean(canCancelOrder && isRoomOrderCancellable(invite));
  const [cancelling, setCancelling] = useState(false);
  // 派单匹配中（快速匹配）：复用「派单记录」匹配中订单的取消派单链路（校验活跃状态 → 无人抢单 → quickMatch/cancel）
  const canCancelMatchHere = Boolean(canCancelOrder && requestNo && invite.matchStatus === "MATCHING" && !matchInvalid && !matchPayable && !paid);
  const [cancellingMatch, setCancellingMatch] = useState(false);
  async function handleCancelMatchDispatch() {
    if (cancellingMatch || !requestNo || !token) {
      return;
    }
    const confirmed = await useAppConfirm.getState().confirm({
      title: "取消派单",
      message: "确定取消这笔派单吗？取消后陪玩将无法再接单。",
      messageAlign: "center",
      confirmText: "取消派单",
      cancelText: "再想想",
    });
    if (!confirmed) {
      return;
    }
    setCancellingMatch(true);
    try {
      // 与派单记录页同款防护：实时核对活跃请求未漂移、且尚无人抢单
      const current = await fetchDispatchActiveQuickMatch(token);
      if (!current || current.requestNo !== requestNo || !isQuickMatchActive(current)) {
        showToast("派单状态已变化，请刷新后重试");
        return;
      }
      const latestGrabs = await fetchQuickMatchGrabList(requestNo, token);
      if (latestGrabs.length > 0) {
        showToast("已有陪玩抢单，请查看派单进度");
        return;
      }
      await cancelQuickMatch(requestNo, token);
      showSuccessToast("已取消派单");
      query.refetch();
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "取消派单失败，请稍后重试");
    } finally {
      setCancellingMatch(false);
    }
  }
  async function handleCancelOrder() {
    if (cancelling) {
      return;
    }
    const confirmed = await useAppConfirm.getState().confirm({
      title: "取消订单",
      message: "确定取消这笔代客订单吗？取消后客户将无法再支付。",
      messageAlign: "center",
      confirmText: "取消订单",
      cancelText: "暂不取消",
    });
    if (!confirmed) {
      return;
    }
    setCancelling(true);
    try {
      await channelRoomApi.cancelOrderInvite(String(invite.inviteId), token!);
      showSuccessToast("订单已取消");
      query.refetch();
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "取消订单失败，请稍后重试");
    } finally {
      setCancelling(false);
    }
  }
  return <View style={styles.card}><View style={styles.icon}><Text style={styles.iconText}>¥</Text></View><View style={styles.content}><Text style={styles.title}>{title}</Text>{showCountdown ? <Text style={styles.amount}>倒计时 {countdown}</Text> : null}{invite.dispatchType === "MATCH" ? <View style={styles.priceRow}><Text style={styles.amount}>接单大神人数</Text><Text style={styles.price}>{grabCount ?? "--"}</Text></View> : invite.dispatchType === "DESIGNATED" ? <View style={styles.priceRow}><Text style={styles.amount}>合计</Text><Text style={styles.price}>{invite.totalAmount ?? "--"}</Text></View> : null}</View>{isBuyer && matching ? <Pressable onPress={openMatch} style={styles.button}><Text style={styles.buttonText}>查看派单进度</Text></Pressable> : canOpen ? <Pressable onPress={() => setVisible(true)} style={styles.button}><Text style={styles.buttonText}>查看并支付</Text></Pressable> : isBuyer && requestNo && invite.matchStatus === "ORDERED" && !paid && invite.tradeStatus !== "CLOSED" && invite.tradeStatus !== "RECONCILING" && (state.remaining == null || state.remaining > 0) ? <Pressable onPress={() => setBatchOpen(true)} style={styles.button}><Text style={styles.buttonText}>查看并支付</Text></Pressable> : isBuyer && paid ? <Pressable onPress={() => router.push({ pathname: "/(tabs)/order", params: { scope: "place" } })} style={styles.button}><Text style={styles.buttonText}>查看订单</Text></Pressable> : null}{canCancelHere ? <Pressable accessibilityRole="button" accessibilityLabel="取消订单" disabled={cancelling} style={[styles.cancelButton, cancelling && styles.cancelButtonBusy]} onPress={handleCancelOrder}><Text style={styles.cancelButtonText}>取消订单</Text></Pressable> : null}{canCancelMatchHere ? <Pressable accessibilityRole="button" accessibilityLabel="取消派单" disabled={cancellingMatch} style={[styles.cancelButton, cancellingMatch && styles.cancelButtonBusy]} onPress={handleCancelMatchDispatch}><Text style={styles.cancelButtonText}>取消派单</Text></Pressable> : null}{visible ? <RoomOrderPaymentSheet inviteId={String(invite.inviteId)} onClose={() => { setVisible(false); query.refetch(); }} /> : null}{batchOpen && requestNo ? <MatchBatchPaymentSheet requestNo={requestNo} onClose={() => { setBatchOpen(false); query.refetch(); }} /> : null}</View>;
}
const styles = StyleSheet.create({ card: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 8, padding: 12, minHeight: 64 }, icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#FFF5F7", alignItems: "center", justifyContent: "center" }, iconText: { color: "#FE1F4C", fontWeight: "600", fontSize: 18 }, content: { flex: 1, gap: 4 }, title: { color: "#fff", fontSize: 14, fontWeight: "600" }, amount: { color: "rgba(255,255,255,0.6)", fontSize: 12 }, button: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: "#FE1F4C" }, buttonText: { color: "white", fontSize: 12 }, cancelButton: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" }, cancelButtonBusy: { opacity: 0.55 }, cancelButtonText: { color: "#fff", fontSize: 12 }, priceRow: { flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" }, price: { color: "#FE1F4C", fontSize: 12, fontWeight: "500" } });
