import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatQuickMatchRoomSharePrices } from "@/features/match/quick-match-room-share-presentation";
import { fetchQuickMatchDetail } from "@/features/match/api/match.api";
import type { QuickMatchRoomShareCardData } from "@/features/message/quick-match-room-share-message";
import { parseServerDateTime } from "@/shared/time/server-date";
import { showToast } from "@/shared/ui/app-toast";

/** 老板分享的派单信息快照；状态查询失败保留快照，合计为单人口径。 */
export function QuickMatchRoomShareCard({ card }: { card: QuickMatchRoomShareCardData }) {
  const prices = formatQuickMatchRoomSharePrices(card);
  const requestType = ({ QUICK_MATCH: "普通单", ACTIVITY: "活动单" } as Record<string, string>)[card.publishSource || ""] || "—";
  const token = useAuthStore(state => state.accessToken);
  const userId = useAuthStore(state => state.user?.id);
  const { data, refetch } = useQuery({
    queryKey: ["quick-match-room-share-status", card.requestNo, userId],
    queryFn: async () => {
      const detail = await fetchQuickMatchDetail(card.requestNo, token!);
      if (detail.status === "MATCHING" && detail.expireTime && parseServerDateTime(detail.expireTime) <= Date.now()) {
        return { ...detail, status: "EXPIRED" as const };
      }
      return detail;
    },
    enabled: Boolean(token && card.requestNo), staleTime: 30_000, retry: false,
  });
  useFocusEffect(useCallback(() => {
    if (token && card.requestNo) {
      refetch().catch(() => {});
    }
  }, [card.requestNo, token, refetch]));
  const status = data?.status || card.status || "";
  const labels: Record<string, string> = { MATCHING: "抢单中", ORDERED: "已下单", CANCELLED: "已取消", EXPIRED: "已超时" };
  const content = card.content || "";
  const match = /\d+\s*秒/.exec(content);
  const service = [card.gameName, card.modeName, card.levelName, card.serviceName].filter(Boolean).join(" / ");
  const fields = [
    ["单价", prices.unitPriceText || "—"], [prices.quantityLabel || "数量", prices.quantityText || "—"],
    ["试音", card.needVoice == null ? "—" : card.needVoice ? "需要试音" : "不需要试音"],
    ["性别", ({ UNKNOWN: "不限", MALE: "仅限男陪", FEMALE: "仅限女陪" } as Record<string, string>)[card.genderRequirement || ""] || "—"],
    ...(card.companionPreference ? [["偏好", card.companionPreference === 1 ? "单陪" : "双陪"]] : []),
    ["加价", prices.surchargeText || "无加价"],
    ...(prices.discountText ? [["优惠", prices.discountText]] : []),
  ];
  const copy = () => {
    Clipboard.setStringAsync(card.requestNo).then(() => showToast("派单编号已复制")).catch(() => showToast("复制失败，请重试"));
  };
  const statusColor = status === "MATCHING" ? "#F7AF46" : status === "ORDERED" ? "#68C58C" : "#A6A6A8";
  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.heading}><Text style={styles.title}>快速匹配派单</Text><Text style={styles.typeTag}>{requestType}</Text>{data?.memberOrder === true ? <Text style={styles.memberOrder}>会员订单</Text> : null}</View><Text style={[styles.status, { color: statusColor }]}>● {labels[status] || "—"}</Text></View>
    <Text style={styles.copy}>{match ? <>{content.slice(0, match.index)}<Text style={styles.strong}>{match[0]}</Text>{content.slice(match.index + match[0].length)}</> : content}</Text>
    <View style={styles.details}>
      <Text style={styles.activity}>{card.activityName || "快速匹配需求"}</Text>
      <Text style={styles.service} numberOfLines={1}>{service}</Text>
      <View style={styles.fields}>{fields.map(([label, value]) => <View key={label} style={styles.field}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>)}</View>
      {card.remark ? <View style={styles.remark}><Text style={styles.label}>备注</Text><Text style={styles.remarkValue} numberOfLines={2}>{card.remark}</Text></View> : null}
      <View style={styles.total}><Text style={styles.label}>单人合计</Text><Text style={styles.amount}>{prices.totalAmountText || "—"} <Text style={styles.diamond}>◆</Text></Text></View>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="复制派单编号" style={styles.meta} onPress={copy}><Text style={styles.metaLabel}>派单编号</Text><Text selectable style={styles.metaValue}>{card.requestNo}</Text></Pressable>
    <View style={styles.meta}><Text style={styles.metaLabel}>发起时间</Text><Text style={styles.metaValue}>{card.createTime?.replace("T", " ").slice(0, 19) || "—"}</Text></View>
  </View>;
}

const styles = StyleSheet.create({
  card: { maxWidth: 400, padding: 12, borderRadius: 10, backgroundColor: "#202022" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  heading: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, flexShrink: 1 },
  memberOrder: { overflow: "hidden", borderRadius: 4, backgroundColor: "#FFE5EB", color: "#FE1F4C", fontSize: 11, fontWeight: "500", lineHeight: 16, paddingHorizontal: 4, paddingVertical: 1 },
  typeTag: { color: "#B9B9BB", backgroundColor: "#3B3B3E", borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, fontSize: 11, lineHeight: 18 },
  title: { color: "#F4F4F5", fontSize: 14, fontWeight: "600" }, status: { fontSize: 11 },
  copy: { marginTop: 10, marginBottom: 12, color: "#E3E3E4", fontSize: 12, lineHeight: 20 }, strong: { fontWeight: "700" },
  details: { padding: 10, borderRadius: 8, backgroundColor: "#2D2D30" },
  activity: { color: "#F4F4F5", fontSize: 13, fontWeight: "600", lineHeight: 20 },
  service: { color: "#B9B9BB", fontSize: 11, lineHeight: 18, marginTop: 4, marginBottom: 8 },
  fields: { flexDirection: "row", flexWrap: "wrap", rowGap: 6 },
  field: { width: "50%", flexDirection: "row", alignItems: "flex-start", gap: 6, paddingRight: 6 },
  label: { color: "#B9B9BB", fontSize: 11, lineHeight: 18 }, value: { color: "#F0F0F1", fontSize: 11, lineHeight: 18, flex: 1 },
  remark: { flexDirection: "row", gap: 6, marginTop: 6 }, remarkValue: { flex: 1, color: "#E0E0E1", fontSize: 11, lineHeight: 18 },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: "#414143", marginTop: 10, paddingTop: 8 },
  amount: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", flexShrink: 1 }, diamond: { color: "#FF6A88", fontSize: 15 },
  meta: { flexDirection: "row", gap: 8, marginTop: 6 }, metaLabel: { color: "#A6A6A8", fontSize: 10, lineHeight: 16 },
  metaValue: { flex: 1, color: "#A6A6A8", fontSize: 10, lineHeight: 16 },
});
