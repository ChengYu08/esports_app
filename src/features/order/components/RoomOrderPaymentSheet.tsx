import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useAuthStore } from "@esports/auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { storage } from "@/core/storage/storage";
import { channelRoomApi, type ChannelOrderInvite } from "@/features/channel/api/channel.api";
import { afterProxyMatchPaidInviteChannel } from "@/features/order/notify-order-paid";
import { proxyBillingLabel } from "@/features/order/proxy-order-presentation";
import { showGlobalToast, showToast } from "@/shared/ui/app-toast";
import { roomOrderApi, type RoomOrderRechargeCommand } from "@/features/channel/api/room-order.api";
import { roomOrderPresentation } from "@/features/channel/room-order-status";
import { fetchStarBalance } from "@/features/mine/api/companion-order.api";
import { fetchRechargeConfig } from "@/features/mine/api/recharge.api";
import { BottomSheet } from "@/shared/ui/BottomSheet";

type PaymentCommand = { requestId: string; expectedVersion: number };
type Saved = { payment?: PaymentCommand; recharge?: RoomOrderRechargeCommand & { intentId?: string } };
const runningCommands = new Set<string>();
const notifiedPayments = new Set<string>();

export function RoomOrderPaymentSheet({ inviteId, onClose }: { inviteId: string | null; onClose: () => void }) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [qr, setQr] = useState("");
  const [showRecharge, setShowRecharge] = useState(false);
  const [planIndex, setPlanIndex] = useState(0);
  const [channelIndex, setChannelIndex] = useState(0);
  const query = useQuery({ queryKey: ["room-order-invite", inviteId, userId], queryFn: () => channelRoomApi.orderInvite(inviteId!, token!), enabled: Boolean(inviteId && token && userId), refetchInterval: 5000 });
  const balance = useQuery({ queryKey: ["room-order-balance", userId], queryFn: () => fetchStarBalance(token!), enabled: Boolean(inviteId && token && userId) });
  const config = useQuery({ queryKey: ["room-order-recharge-config", userId], queryFn: () => fetchRechargeConfig(token!, "WINDOWS"), enabled: Boolean(showRecharge && token) });
  const refetchInvite = query.refetch;
  const refetchBalance = balance.refetch;
  const invite = query.data;
  const key = `room-order-commands:${userId}:${inviteId}`;
  const notifyPaidCompanions = useCallback((paidInvite: ChannelOrderInvite | undefined) => {
    if (!token || !userId || !inviteId || paidInvite?.dispatchType !== "DESIGNATED") {
      return;
    }
    const notificationKey = `${userId}:${inviteId}`;
    if (notifiedPayments.has(notificationKey)) {
      return;
    }
    notifiedPayments.add(notificationKey);
    const companionUserIds = [...new Set((paidInvite.items ?? []).flatMap((item) => item.companionUserId != null && String(item.companionUserId) !== "0" ? [String(item.companionUserId)] : []))];
    if (!companionUserIds.length) {
      showToast("支付成功，未获取到陪玩信息，请手动邀请陪玩");
      return;
    }
    afterProxyMatchPaidInviteChannel({ companionUserIds, token });
  }, [token, userId, inviteId]);

  useEffect(() => {
    if (!inviteId || !userId || !token) { return; }
    let active = true;
    const restore = async () => {
      const raw = await storage.get(key);
      if (!raw || !active) { return; }
      const saved = JSON.parse(raw) as Saved;
      if (!saved.recharge || !active) { return; }
      setShowRecharge(true);
      if (saved.recharge.intentId) {
        const result = await roomOrderApi.recharge(saved.recharge.intentId, token);
        if (active && useAuthStore.getState().accessToken === token && result.rechargeStatus === "PENDING" && result.qrCode) { setQr(result.qrCode); }
      }
    };
    restore().catch(() => { if (active) { setError("恢复充值状态失败，请稍后重试"); } });
    return () => { active = false; };
  }, [inviteId, userId, token, key]);
  useEffect(() => {
    if (!qr || !token || !userId || !inviteId) { return; }
    let active = true;
    const check = async () => {
      if (runningCommands.has(key)) { return; }
      runningCommands.add(key);
      try {
      const raw = await storage.get(key);
      const saved = raw ? JSON.parse(raw) as Saved : {};
      if (!saved.recharge?.intentId) { return; }
      const result = await roomOrderApi.recharge(saved.recharge.intentId, token);
      if (!active || useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(userId)) { return; }
      if (["SUCCEEDED", "CLOSED"].includes(result.autoPayStatus) && result.rechargeStatus !== "PENDING") {
        delete saved.recharge; await storage.set(key, JSON.stringify(saved));
        setQr(""); const latest = await refetchInvite(); await refetchBalance();
        if (result.autoPayStatus === "SUCCEEDED") { await client.invalidateQueries({ queryKey: ["orders"] }); notifyPaidCompanions(latest.data ?? invite); onClose(); }
        else { setError("充值已结束，请查看订单状态"); }
      }
      } finally { runningCommands.delete(key); }
    };
    const timer = setInterval(() => { check().catch(() => {}); }, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [qr, token, userId, inviteId, key, refetchInvite, refetchBalance, client, onClose, notifyPaidCompanions, invite]);
  const load = async (): Promise<Saved> => { const value = await storage.get(key); return value ? JSON.parse(value) as Saved : {}; };
  const save = async (saved: Saved) => { await storage.set(key, JSON.stringify(saved)); };
  const checkPayable = (current: ChannelOrderInvite, updatedAt: number) => {
    const state = roomOrderPresentation(current, Math.max(0, Date.now() - updatedAt));
    if (state.payable) {
      return true;
    }
    if (["订单已失效", "订单已关闭", "派单已取消", "订单已支付"].includes(state.title)) {
      onClose();
      showGlobalToast(state.title === "订单已失效" ? "订单已失效，请重新下单" : `${state.title}，无法继续支付`);
      return false;
    }
    setError(state.title === "订单待支付" ? "订单暂不可支付，请刷新后重试" : `${state.title}，暂时无法支付`);
    return false;
  };
  const confirm = async () => {
    if (!invite || !token || !userId || !inviteId || invite.version == null || String(invite.buyerUserId) !== String(userId) || busyRef.current || runningCommands.has(key)) { return; }
    if (!checkPayable(invite, query.dataUpdatedAt)) {
      return;
    }
    runningCommands.add(key);
    busyRef.current = true; setBusy(true); setError("");
    try {
      const saved = await load();
      if (!saved.payment && invite.tradeStatus === "PENDING_PAY" && balance.data != null && balance.data < Number(invite.totalAmount)) { setShowRecharge(true); return; }
      const command = saved.payment ?? { requestId: randomUUID(), expectedVersion: invite.version };
      saved.payment = command;
      await save(saved);
      const result = await roomOrderApi.pay(inviteId, token, command);
      if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(userId)) { return; }
      if (result.outcome === "SUCCEEDED" || (result.outcome === "REJECTED" && result.error?.errorCode !== "PAYMENT_PROCESSING")) {
        delete saved.payment; await save(saved);
      }
      const latest = await query.refetch();
      const latestBalance = await balance.refetch();
      if (result.outcome === "SUCCEEDED" || latest.data?.tradeStatus === "PAID") {
        delete saved.payment; await save(saved);
        notifyPaidCompanions(latest.data ?? invite);
        await client.invalidateQueries({ queryKey: ["orders"] }); onClose(); return;
      }
      if (latest.isSuccess && latest.data && !checkPayable(latest.data, latest.dataUpdatedAt)) {
        return;
      }
      if (latest.data?.tradeStatus === "PENDING_PAY" && latestBalance.data != null && latestBalance.data < Number(latest.data.totalAmount)) { setShowRecharge(true); return; }
      setError(result.error?.message || "支付结果确认中，请稍后重试");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "支付结果未知，请重试原请求"); }
    finally { runningCommands.delete(key); busyRef.current = false; setBusy(false); }
  };
  const recharge = async () => {
    if (!invite || !token || !userId || !inviteId || invite.version == null || String(invite.buyerUserId) !== String(userId) || busyRef.current || runningCommands.has(key)) { return; }
    if (!checkPayable(invite, query.dataUpdatedAt)) {
      return;
    }
    const plan = config.data?.plans?.[planIndex]; const channel = config.data?.channels?.[channelIndex];
    if (!plan?.moneyAmount || !channel?.payChannel || !channel.payWay) { setError("请选择充值档位和支付方式"); return; }
    runningCommands.add(key); busyRef.current = true; setBusy(true); setError("");
    try {
      const saved = await load();
      const command = saved.recharge ?? { requestId: randomUUID(), expectedVersion: invite.version, moneyAmount: String(plan.moneyAmount), payChannel: channel.payChannel, payWay: channel.payWay };
      if (command.moneyAmount !== String(plan.moneyAmount) || command.payChannel !== channel.payChannel || command.payWay !== channel.payWay) { throw new Error("已有充值请求，请使用原金额和支付方式继续"); }
      saved.recharge = command; await save(saved);
      if (command.intentId) {
        const existing = await roomOrderApi.recharge(command.intentId, token);
        if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(userId)) { return; }
        if (existing.autoPayStatus === "SUCCEEDED") { delete saved.recharge; await save(saved); const latest = await query.refetch(); await balance.refetch(); await client.invalidateQueries({ queryKey: ["orders"] }); notifyPaidCompanions(latest.data ?? invite); onClose(); return; }
        if (existing.autoPayStatus === "CLOSED" && existing.rechargeStatus !== "PENDING") { delete saved.recharge; await save(saved); setError("充值已结束，请重新选择充值方式"); return; }
        if (existing.rechargeStatus === "PENDING" && existing.qrCode) { setQr(existing.qrCode); return; }
        setError("充值状态确认中，请稍后重试"); return;
      }
      const { intentId: ignored, ...action } = command;
      const result = await roomOrderApi.createRecharge(inviteId, token, action);
      if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(userId)) { return; }
      if (result.result?.intentId) { saved.recharge = { ...command, intentId: String(result.result.intentId) }; await save(saved); }
      if (result.outcome === "REJECTED") { if (!result.result && !["RECHARGE_CREATE_UNKNOWN", "RECHARGE_IN_PROGRESS", "PAYMENT_PROCESSING"].includes(result.error?.errorCode || "")) { delete saved.recharge; await save(saved); } throw new Error(result.error?.message || "充值请求失败"); }
      if (result.result?.qrCode) { setQr(result.result.qrCode); return; }
      setError("充值结果确认中，请稍后重试原请求");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "充值结果未知，请重试原请求"); }
    finally { runningCommands.delete(key); busyRef.current = false; setBusy(false); }
  };
  return <BottomSheet visible={Boolean(inviteId)} onClose={busy ? () => {} : onClose} contentStyle={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
    <View style={styles.person}><Text style={[styles.title, { flex: 1 }]}>钻石支付</Text><Pressable onPress={onClose} disabled={busy} accessibilityLabel="关闭"><Text style={styles.title}>×</Text></Pressable></View><Text style={styles.hint}>请在有效期内支付，否则订单自动取消</Text>
    <ScrollView style={{ maxHeight: 400 }}>
      {invite?.items?.length ? <View style={styles.items}>
        {invite.items.map((item, index) => <View key={String(item.itemId)} style={[styles.item, index > 0 && styles.itemDivider]}>
          <Text style={styles.itemTitle}>{item.displayName}</Text>
          <View style={styles.itemDetails}>
            <View style={styles.companionColumn}>
              <Text style={styles.itemLabel}>陪玩</Text>
              <View style={styles.person}>
                <UserAvatar userId={item.companionUserId} source={item.companionAvatar ? { uri: item.companionAvatar } : require("../../../../assets/images/avatar_default.webp")} size={16} imageStyle={styles.avatar} />
                <Text numberOfLines={1} style={styles.itemValue}>{item.companionNickname || "陪玩"}</Text>
              </View>
            </View>
            <View style={styles.quantityColumn}>
              <Text style={styles.itemLabel}>{proxyBillingLabel(item.unitName)}</Text>
              <Text style={styles.itemValue} numberOfLines={1}>{item.quantity}{item.unitName}</Text>
            </View>
            <View style={styles.amountColumn}>
              <Text style={styles.itemLabel}>价格</Text>
              <Text style={styles.itemValue} numberOfLines={1}>{item.itemTotal}</Text>
              {Number(item.surchargeAmount) > 0 ? <Text style={styles.itemLabel}>含加价 {item.surchargeAmount}</Text> : null}
            </View>
          </View>
        </View>)}
      </View> : null}
      <View style={styles.totalRow}><Text style={styles.totalLabel}>订单合计</Text><View style={styles.totalValue}><Text style={styles.totalAmount}>{invite?.totalAmount ?? "—"}</Text></View></View>
      <View style={styles.totalRow}><Text style={styles.totalLabel}>我的钻石</Text><View style={styles.totalValue}><Text style={styles.balanceAmount}>{balance.data ?? "加载中"}</Text></View></View>
      {showRecharge ? <><Text style={styles.line}>选择充值金额</Text><View style={styles.choices}>{config.data?.plans?.map((plan, index) => <Pressable key={String(plan.moneyAmount)} onPress={() => setPlanIndex(index)} style={[styles.choice, index === planIndex && styles.selected]}><Text>{plan.moneyAmount} 元</Text></Pressable>)}</View><Text style={styles.line}>选择支付方式</Text><View style={styles.choices}>{config.data?.channels?.map((channel, index) => <Pressable key={channel.key || String(index)} onPress={() => setChannelIndex(index)} style={[styles.choice, index === channelIndex && styles.selected]}><Text>{channel.label}</Text></Pressable>)}</View></> : null}
      {qr ? <View style={styles.qr}><QRCode value={qr} size={190} /><Text style={styles.hint}>请使用支付应用扫码，完成后返回查看状态</Text></View> : null}
      {error || query.isError || balance.isError || config.isError ? <Text style={styles.error}>{error || "加载失败，请关闭后重试"}</Text> : null}
    </ScrollView>
    <Pressable disabled={busy || !invite || balance.data == null} style={styles.button} onPress={showRecharge ? recharge : confirm}><Text style={styles.white}>{busy ? "处理中…" : showRecharge ? "确认充值" : Number(invite?.totalAmount ?? 0) > (balance.data ?? 0) ? "充值并支付" : "确认支付"}</Text></Pressable>
  </BottomSheet>;
}
const styles = StyleSheet.create({
  sheet: { padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: "#0D0D0F" },
  hint: { fontSize: 12, lineHeight: 18, color: "#656566", marginVertical: 8 },
  items: { marginTop: 8, marginBottom: 8, backgroundColor: "#F7F7F7", borderRadius: 8, overflow: "hidden" },
  item: { paddingVertical: 12, marginHorizontal: 16, gap: 8 },
  itemDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#DEDEE0" },
  itemTitle: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "600" },
  itemDetails: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  companionColumn: { flex: 1, minWidth: 0, gap: 4 },
  quantityColumn: { minWidth: 48, gap: 4 },
  amountColumn: { minWidth: 48, maxWidth: "35%", gap: 4 },
  itemLabel: { color: "#999999", fontSize: 12, lineHeight: 18 },
  itemValue: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, flexShrink: 1 },
  person: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  avatar: { width: 16, height: 16, borderRadius: 8 },
  totalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8 },
  totalLabel: { fontSize: 14, lineHeight: 22, color: "#666666" },
  totalValue: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
  totalAmount: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  balanceAmount: { color: "#FE1F4C", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  line: { fontSize: 14, color: "#0D0D0F" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  choice: { padding: 8, borderWidth: 1, borderColor: "#E9E9EB", borderRadius: 6 },
  selected: { borderColor: "#FE1F4C", backgroundColor: "#FFF5F7" },
  qr: { alignItems: "center", padding: 16 },
  error: { color: "#FE1F4C", marginTop: 8 },
  button: { backgroundColor: "#FE1F4C", height: 42, borderRadius: 8, alignItems: "center", justifyContent: "center", marginTop: 16 },
  white: { color: "white", fontSize: 14, fontWeight: "500" },
});
