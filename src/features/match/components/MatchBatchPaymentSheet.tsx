import { useAuthStore } from "@esports/auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { batchPayQuickMatch, fetchQuickMatchPayable } from "@/features/match/api/match.api";
import type { QuickMatchPayable } from "@/features/match/api/match.types";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { CachedImage } from "@/shared/ui/CachedImage";
import { useStarBalance } from "@/features/mine/hooks/use-star-balance";
import { useHomeGames } from "@/features/home/hooks/use-home-data";

function signature(value: QuickMatchPayable) {
  return JSON.stringify([value.realPayAmount ?? value.totalPrice, (value.orders ?? []).map((order) => [order.orderId, order.realPayAmount ?? order.totalPrice]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);
}

export function MatchBatchPaymentSheet({ requestNo, onClose }: { requestNo: string; onClose: () => void }) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const query = useQuery({ queryKey: ["quick-match-payable", userId, requestNo], queryFn: () => fetchQuickMatchPayable(requestNo, token!), enabled: Boolean(token && userId) });
  const balance = useStarBalance(token, Boolean(token && userId));
  const games = useHomeGames();
  const pay = async () => {
    if (!token || !userId || !query.data?.orderCount || !query.data.orders?.length || lock.current) { return; }
    if (balance == null) { setError("钻石余额加载中，请稍后重试"); return; }
    if (balance < (query.data.realPayAmount ?? query.data.totalPrice)) { onClose(); router.push("/star-recharge"); return; }
    lock.current = true; setBusy(true); setError("");
    try {
      const latest = await fetchQuickMatchPayable(requestNo, token);
      if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(userId)) { return; }
      if (latest.requestNo !== requestNo || !latest.orderCount || !latest.orders?.length) { await query.refetch(); setError("本批次已无待支付订单，请查看订单状态"); return; }
      if (signature(latest) !== signature(query.data)) { await query.refetch(); setError("订单明细已变化，请重新核对后支付"); return; }
      await batchPayQuickMatch(requestNo, token);
      if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(userId)) { return; }
      await Promise.all([client.invalidateQueries({ queryKey: ["orders"] }), client.invalidateQueries({ queryKey: ["room-order-invite"] })]);
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "支付失败，请稍后重试"); }
    finally { lock.current = false; setBusy(false); }
  };
  return <BottomSheet visible onClose={busy ? () => {} : onClose} contentStyle={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
    <View style={styles.header}><Text style={styles.title}>钻石支付</Text><Pressable disabled={busy} accessibilityLabel="关闭" onPress={onClose}><Text style={styles.title}>×</Text></Pressable></View>
    <Text style={styles.hint}>请核对本批次订单明细后支付</Text>
    <ScrollView style={{ maxHeight: 400 }}>{query.data?.orders?.map((order) => <View key={order.orderId} style={styles.card}><View style={styles.person}><CachedImage source={order.companionAvatar ? { uri: order.companionAvatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.avatar} /><Text numberOfLines={1} style={styles.personName}>{order.companionNickname || "陪玩"}</Text></View><View style={styles.gameRow}>{games.data?.find((game) => game.name === order.gameName)?.iconUrl ? <CachedImage source={{ uri: games.data.find((game) => game.name === order.gameName)!.iconUrl! }} style={styles.gameIcon} /> : null}<Text style={styles.gameText}>{[order.gameName, order.gameModeName, order.gameLevelName, order.serviceName].filter(Boolean).join(" / ")}</Text></View><View style={styles.priceRow}><Text style={styles.detailText}>{order.quantity ?? 1} {order.billingUnitName || "小时"}</Text><CachedImage source={require("../../../../assets/mine/star-recharge-diamond-3f6fcf.png")} style={styles.diamond} /><Text style={styles.price}>{order.realPayAmount ?? order.totalPrice ?? "—"}</Text></View></View>)}<View style={styles.priceRow}><Text style={styles.total}>订单合计</Text><CachedImage source={require("../../../../assets/mine/star-recharge-diamond-3f6fcf.png")} style={styles.diamond} /><Text style={styles.price}>{query.data?.realPayAmount ?? query.data?.totalPrice ?? "—"}</Text></View><Text style={styles.total}>我的钻石　{balance ?? "加载中"}</Text><Text style={styles.error}>{error || (query.isLoading ? "正在加载订单" : query.isError ? "加载失败，请关闭后重试" : !query.data?.orderCount ? "本批次已无待支付订单" : "")}</Text></ScrollView>
    <Pressable disabled={busy || !query.data?.orderCount || balance == null} onPress={pay} style={styles.button}><Text style={styles.buttonText}>{busy ? "支付中…" : balance != null && balance < (query.data?.realPayAmount ?? query.data?.totalPrice ?? 0) ? "去充值" : "确认支付"}</Text></Pressable>
  </BottomSheet>;
}
const styles = StyleSheet.create({ sheet: { padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12 }, header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, title: { fontSize: 16, fontWeight: "600", color: "#0D0D0F" }, hint: { color: "#656566", fontSize: 12, marginVertical: 8 }, card: { backgroundColor: "#F7F7F7", borderRadius: 8, padding: 12, gap: 8, marginBottom: 8 }, person: { flexDirection: "row", alignItems: "center", gap: 6 }, gameRow: { flexDirection: "row", alignItems: "center", gap: 6 }, gameIcon: { width: 20, height: 20, borderRadius: 4 }, gameText: { flex: 1, color: "#0D0D0F", fontSize: 12, lineHeight: 18 }, detailText: { color: "#656566", fontSize: 12, marginRight: 6 }, priceRow: { flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" }, diamond: { width: 14, height: 14 }, price: { color: "#FE1F4C", fontSize: 14, fontWeight: "600" }, personName: { flexShrink: 1, color: "#0D0D0F", fontSize: 14, lineHeight: 22 }, avatar: { width: 24, height: 24, borderRadius: 12 }, total: { fontSize: 14, color: "#0D0D0F", }, error: { color: "#FE1F4C", marginTop: 8 }, button: { marginTop: 16, height: 42, borderRadius: 8, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, buttonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" } });
