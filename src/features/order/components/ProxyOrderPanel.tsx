import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useAuthStore } from "@esports/auth";
import { Copy16Regular } from "@fluentui/react-native-icons";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cancelQuickMatch, fetchQuickMatchDetail, raiseQuickMatchPrice } from "@/features/match/api/match.api";
import { canRaiseMatchPrice } from "@/features/match/match-surcharge";
import { DispatchSurchargeField } from "@/features/channel/components/DispatchSurchargeField";
import { useUserProfileStore } from "@/features/auth/user-profile-store";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { parseServerDateTime } from "@/shared/time/server-date";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { isValidSurcharge } from "../surcharge";
import { proxyBillingLabel, proxyBillingValue, proxyItemTitle, proxyOrderStatus } from "../proxy-order-presentation";
import { fetchProxyOrders, type ProxyFilter, type ProxyOrderItem, type ProxyOrderRecord } from "../proxy-order.api";

function Row({ label, value }: { label: string; value?: string | number | null }) {
  return <View style={styles.row}><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowValue}>{value ?? "—"}</Text></View>;
}

function CopyNumber({ number }: { number: string }) {
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(number);
      showToast("编号已复制");
    } catch {
      showToast("复制失败，请稍后重试");
    }
  };
  return <Pressable accessibilityRole="button" accessibilityLabel="复制邀请编号" hitSlop={8} onPress={copy}>
    <Copy16Regular color="#999999" width={14} height={14} />
  </Pressable>;
}

type Person = { id?: string | number | null; nickname?: string | null; avatar?: string | null };

function PersonRow({ label, person }: { label: string; person: Person }) {
  const name = person.nickname || "用户";
  const id = person.id == null || String(person.id) === "" ? "" : String(person.id);
  return <View style={styles.personRow}>
    <Text style={styles.rowLabel}>{label}</Text>
    <UserAvatar userId={person.id} source={person.avatar ? { uri: person.avatar } : require("../../../../assets/images/avatar_default.webp")} size={14} imageStyle={styles.personAvatar} />
    <View style={styles.personText}>
      <Text style={styles.personName} numberOfLines={1}>{name}</Text>
      {id ? <Text style={styles.personId}>（{id}）</Text> : null}
    </View>
  </View>;
}

type DesignatedItemProps = {
  /** 加粗标题：游戏/模式 */
  title?: string | null;
  name?: string | null;
  avatar?: string | null;
  userId?: string | number | null;
  /** 数量维度的标签：时长 / 对局数 */
  label: string;
  value?: string | number | null;
  price?: string | number | null;
  surchargeAmount?: string | number | null;
};

/** 指定派单的单个陪玩师明细（设计稿 3308-145506）：加粗的「游戏/模式」标题 + 陪玩 / 时长(对局数) / 价格 三列 */
function DesignatedItem({ title, name, avatar, userId, label, value, price, surchargeAmount }: DesignatedItemProps) {
  return <View style={styles.summaryItem}>
    {title ? <Text style={styles.detailTitle}>{title}</Text> : null}
    <View style={styles.summaryColumns}>
      <View style={[styles.summaryColumn, styles.summaryColumnCompanion]}>
        <Text style={styles.rowLabel}>陪玩</Text>
        <View style={styles.personRow}>
          <UserAvatar userId={userId} source={avatar ? { uri: avatar } : require("../../../../assets/images/avatar_default.webp")} size={14} imageStyle={styles.personAvatar} />
          <Text style={styles.personName} numberOfLines={1}>{name || "陪玩"}</Text>
        </View>
      </View>
      <View style={styles.summaryColumn}><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowValue}>{value ?? "—"}</Text></View>
      <View style={styles.summaryColumn}><Text style={styles.rowLabel}>价格</Text><Text style={styles.rowValue}>{price ?? "—"}</Text>{Number(surchargeAmount) > 0 ? <Text style={styles.price}>含加价 {surchargeAmount}</Text> : null}</View>
    </View>
  </View>;
}

/** 旧版本服务端只下发摘要字符串时的回退。摘要里的单位由服务端固定拼成「小时」，不能视作实际计费单位，也取不到游戏标题。 */
function LegacyDesignatedItem({ summary }: { summary: string }) {
  const match = /^(.*?) · (\d+)小时 · (\d+(?:\.\d+)?)钻$/.exec(summary);
  if (!match) {
    return <Text style={styles.detailTitle}>{summary}</Text>;
  }
  return <DesignatedItem name={match[1]} label={proxyBillingLabel("小时")} value={match[2]} price={match[3]} />;
}

type DesignatedEntry = { kind: "item"; data: ProxyOrderItem } | { kind: "summary"; text: string };

function Card({ item, now, creator, buyer, onCancel, onRaise, active, token, userId }: { item: ProxyOrderRecord; now: number; creator: Person; buyer: Person; onCancel: (item: ProxyOrderRecord) => void; onRaise: (no: string) => void; active: boolean; token: string | null; userId?: string | number }) {
  const detail = useQuery({
    queryKey: ["proxy-dispatch-detail", userId, item.quickMatchRequestNo],
    queryFn: ({ signal }) => fetchQuickMatchDetail(item.quickMatchRequestNo!, token!, signal),
    enabled: Boolean(active && token && userId && item.dispatchType === "MATCH" && item.quickMatchRequestNo),
    staleTime: 60_000,
    retry: false,
  });
  const billingUnit = detail.data?.billingUnitName;
  const surchargeAmount = detail.data?.surchargeAmount ?? 0;
  const canRaise = active && !!item.quickMatchRequestNo && item.dispatchType === "MATCH"
    && canRaiseMatchPrice(detail.data, userId, now);
  const status = proxyOrderStatus(item, now);
  const remaining = item.expireTime ? Math.max(0, Math.floor((parseServerDateTime(item.expireTime) - now) / 1000)) : NaN;
  const countdown = Number.isFinite(remaining) && remaining > 0 && (status.label === "匹配中" || status.label === "待支付")
    ? ` ${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}` : "";
  const ranks: Record<string, string> = { UNLIMITED: "不限段位", STAR: "星耀", KING: "王者", GLORY: "荣耀王者", PEAK: "巅峰赛" };
  const voices: Record<string, string> = { NONE: "不过音", OPTIONAL: "可试音", MUST: "需通过试音" };
  const requirement = `${ranks[item.rankRequirement || "UNLIMITED"] || "不限段位"} / ${voices[item.voiceRequirement || (item.needVoice ? "MUST" : "NONE")] || "不过音"}`;
  const canCancel = item.dispatchType === "MATCH" && status.filter === "matching" && (item.status === "MATCHING" || item.status === "WAITING_CONFIRM") && Boolean(item.quickMatchRequestNo);
  // 指定派单明细：优先用服务端下发的结构化明细（含真实计价单位、购买数量与游戏标题）；
  // 旧版本服务端未下发 items 时回退解析摘要字符串
  const designatedEntries: DesignatedEntry[] = item.items?.length
    ? item.items.map((data) => ({ kind: "item" as const, data }))
    : (item.itemSummary ? item.itemSummary.split("；") : ["—"]).map((text) => ({ kind: "summary" as const, text }));
  return <View style={styles.card}>
    <View style={styles.cardHeader}><View style={styles.headerNumber}><Text style={styles.number}>邀请编号：{item.bizNo}</Text><CopyNumber number={item.bizNo} /></View><Text style={[styles.status, status.filter === "matching" && styles.statusActive, status.filter === "paid" && styles.statusPaid]}>{status.label}{countdown}</Text></View>
    <PersonRow label="派单人" person={creator} />
    <PersonRow label="老板" person={buyer} />
    <View style={[styles.detail, item.dispatchType === "DESIGNATED" && styles.detailStack]}>
      {item.dispatchType === "MATCH" ? <>
        {/* 游戏标题不带图标（对齐派单记录设计稿，灰色信息区内仅文字） */}
        <Text style={styles.gameTitle}>{[item.gameName, item.modeName, item.levelName, item.serviceName].filter(Boolean).join(" / ") || "—"}</Text>
        <Row label="要求" value={requirement} />
        <Row label={proxyBillingLabel(billingUnit)} value={proxyBillingValue(item.quantity, billingUnit)} />
        {detail.data ? <Row label="累计加价" value={surchargeAmount > 0 ? `${surchargeAmount} 钻石 / 人` : "未加价"} /> : null}
        <Row label="备注" value={item.remark?.trim() || "-"} />
      </> : designatedEntries.map((entry, index) => <View key={`${index}-${entry.kind === "item" ? entry.data.companionUserId ?? "" : entry.text}`} style={index > 0 ? styles.summaryDivider : undefined}>
        {entry.kind === "item" ? <DesignatedItem userId={entry.data.companionUserId} title={proxyItemTitle(entry.data)} name={entry.data.companionNickname} avatar={entry.data.companionAvatar} label={proxyBillingLabel(entry.data.unitName)} value={proxyBillingValue(entry.data.quantity, entry.data.unitName)} price={entry.data.itemTotal} surchargeAmount={entry.data.surchargeAmount} /> : <LegacyDesignatedItem summary={entry.text} />}
      </View>)}
    </View>
    <View style={styles.cardFooter}>
      <Text style={styles.time}>{item.createTime?.replace("T", " ").slice(0, 19) || "—"}</Text>
      <View style={styles.actions}>
        {canRaise ? <Pressable style={styles.button} onPress={() => onRaise(item.quickMatchRequestNo!)}><Text style={styles.buttonText}>{surchargeAmount > 0 ? "继续加价" : "加价"}</Text></Pressable> : null}
        {canCancel ? <Pressable style={styles.button} onPress={() => onCancel(item)}><Text style={styles.buttonText}>取消派单</Text></Pressable> : null}
      </View>
    </View>
  </View>;
}

export function ProxyOrderPanel({ filter, active, bottomPadding }: { filter: ProxyFilter; active: boolean; bottomPadding?: number }) {
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;
  const profiles = useUserProfileStore((state) => state.byId);
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());
  const [target, setTarget] = useState<ProxyOrderRecord | null>(null);
  const [pending, setPending] = useState(false);
  const client = useQueryClient();
  const [raiseTarget, setRaiseTarget] = useState<{ no: string; key: string } | null>(null);
  const [draft, setDraft] = useState("10");
  const [raising, setRaising] = useState(false);
  const [locked, setLocked] = useState(false);
  const [raiseError, setRaiseError] = useState("");
  const raiseBusyRef = useRef(false);

  function openRaise(no: string) {
    setDraft("10");
    setLocked(false);
    setRaiseError("");
    setRaiseTarget({ no, key: randomUUID() });
  }

  function closeRaise() {
    if (!raiseBusyRef.current) {
      setRaiseTarget(null);
    }
  }

  async function confirmRaise() {
    if (!raiseTarget || !token || !isValidSurcharge(draft) || raiseBusyRef.current) {
      return;
    }
    raiseBusyRef.current = true;
    setRaising(true);
    setRaiseError("");
    const detailKey = ["proxy-dispatch-detail", userId, raiseTarget.no];
    try {
      if (!locked) {
        const current = await fetchQuickMatchDetail(raiseTarget.no, token);
        if (!canRaiseMatchPrice(current, userId, Date.now())) {
          throw new Error("该派单当前不支持加价");
        }
      }
      if (useAuthStore.getState().accessToken !== token) {
        return;
      }
      setLocked(true);
      const updated = await raiseQuickMatchPrice(raiseTarget.no, Number(draft), raiseTarget.key, token);
      if (useAuthStore.getState().accessToken !== token) {
        return;
      }
      await client.cancelQueries({ queryKey: detailKey, exact: true });
      client.setQueryData(detailKey, updated);
      setRaiseTarget(null);
      showToast("加价成功");
    } catch (error) {
      setRaiseError(error instanceof Error ? error.message : "加价未确认，请重试");
    } finally {
      raiseBusyRef.current = false;
      setRaising(false);
    }
  }
  const query = useInfiniteQuery({
    queryKey: ["proxy-orders", userId],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => fetchProxyOrders(token!, pageParam, signal),
    getNextPageParam: (last, pages) => last.hasMore ? pages.length + 1 : undefined,
    enabled: active && Boolean(token && userId),
  });
  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const items = useMemo(() => (query.data?.pages.flatMap((page) => page.records) ?? []).filter((item) => (filter === "all" || proxyOrderStatus(item, now).filter === filter)), [query.data, filter, now]);
  const buyerIds = useMemo(() => Array.from(new Set((query.data?.pages.flatMap((page) => page.records) ?? [])
    .filter((item) => item.buyerUserId != null)
    .map((item) => String(item.buyerUserId)))), [query.data]);
  useEffect(() => {
    if (!active || !token || buyerIds.length === 0) {
      return;
    }
    useUserProfileStore.getState().hydrateProfiles(buyerIds, token);
  }, [active, buyerIds, token]);
  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError, refetch } = query;
  useEffect(() => {
    if (active && items.length < 10 && hasNextPage && !isFetching && !isFetchNextPageError) {
      fetchNextPage();
    }
  }, [active, items.length, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);
  const confirmCancel = useCallback(async () => {
    if (!target?.quickMatchRequestNo || !token || pending) {
      return;
    }
    setPending(true);
    try {
      await cancelQuickMatch(target.quickMatchRequestNo, token);
      setTarget(null);
      await refetch();
      showToast("已取消派单");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "取消派单失败");
    } finally {
      setPending(false);
    }
  }, [target, token, pending, refetch]);
  return <View style={styles.screen}>
    <FlatList data={items} keyExtractor={(item) => `${item.dispatchType}-${item.bizNo}`} renderItem={({ item }) => {
      const buyerProfile = profiles[String(item.buyerUserId)];
      return <Card item={item} now={now} onCancel={setTarget} onRaise={openRaise} active={active} token={token} userId={userId}
        creator={{ id: user?.id, nickname: item.creatorNickname || user?.nickname, avatar: user?.headImage }}
        buyer={{ id: item.buyerUserId, nickname: item.buyerNickname || buyerProfile?.nickname, avatar: buyerProfile?.headImage }} />;
    }}
      contentContainerStyle={{ flexGrow: 1, paddingTop: 8, paddingBottom: insets.bottom + (bottomPadding ?? 80) }}
      ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      ListEmptyComponent={query.isLoading || (query.hasNextPage && !query.isError && !query.isFetchNextPageError) ? <LoadingState /> : <ListFallbackState kind={query.isError || query.isFetchNextPageError ? "loadFailed" : "empty"} message={query.isError || query.isFetchNextPageError ? undefined : "暂无发单记录"} onRetry={query.isFetchNextPageError ? query.fetchNextPage : query.refetch} />}
      ListFooterComponent={items.length ? <PaginationFooter loading={query.isFetchingNextPage} hasMore={query.hasNextPage} pageCount={query.data?.pages.length} failed={query.isFetchNextPageError} onRetry={query.fetchNextPage} /> : null}
      onEndReached={() => { if (query.hasNextPage && !query.isFetching) { query.fetchNextPage(); } }} onEndReachedThreshold={0.35}
      refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={query.refetch} tintColor="#FE1F4C" />} />
    <BottomSheet visible={active && Boolean(raiseTarget)} onClose={closeRaise} contentStyle={styles.raiseSheet} keyboardAvoiding>
      <Text style={styles.detailTitle}>订单加价</Text>
      <DispatchSurchargeField value={draft} unit="人" disabled={raising || locked} onChange={setDraft} required />
      {raiseError ? <Text accessibilityRole="alert" style={styles.price}>{raiseError}</Text> : null}
      <View style={styles.actions}>
        <Pressable disabled={raising} onPress={closeRaise} style={styles.button}><Text style={styles.buttonText}>取消</Text></Pressable>
        <Pressable disabled={raising || !isValidSurcharge(draft)} onPress={confirmRaise} style={[styles.button, (raising || !isValidSurcharge(draft)) && styles.disabledButton]}>
          <Text style={styles.buttonText}>{raising ? "加价中…" : "确认加价"}</Text>
        </Pressable>
      </View>
    </BottomSheet>
    <AppPrompt visible={Boolean(target)} title="取消派单" message="取消后老板将无法支付该派单，确定取消？" cancelText="再想想" confirmText="取消派单" onCancel={() => { if (!pending) { setTarget(null); } }} onConfirm={confirmCancel} />
  </View>;
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  raiseSheet: { padding: 16, gap: 12 },
  disabledButton: { opacity: 0.5 },
  screen: { flex: 1 }, card: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, headerNumber: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }, number: { flexShrink: 1, fontSize: 14, fontWeight: "500", lineHeight: 22, color: "#0A0A0A" },
  status: { color: "#979799", fontSize: 11, lineHeight: 16, fontWeight: "500" }, statusActive: { color: "#1E5EFF" }, statusPaid: { color: "#FF943D" }, row: { flexDirection: "row", gap: 8, alignItems: "flex-start" }, rowLabel: { minWidth: 36, flexShrink: 0, color: "#999999", fontSize: 12, lineHeight: 18 }, rowValue: { flex: 1, color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 4, minWidth: 0 }, personAvatar: { width: 14, height: 14, borderRadius: 7 }, personText: { flexDirection: "row", flexShrink: 1, alignItems: "center" }, personName: { flexShrink: 1, color: "#0A0A0A", fontSize: 12, lineHeight: 18 }, personId: { flexShrink: 0, color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  gameRow: { flexDirection: "row", alignItems: "center", gap: 6 }, gameTitle: { flex: 1, color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" }, priceRow: { flexDirection: "row", alignItems: "center", gap: 4, flex: 1 }, price: { color: "#FE1F4C", fontSize: 12, lineHeight: 18, flexShrink: 1 },
  summaryItem: { gap: 8 },
  // 三列两端对齐（设计稿 3308-145506 space-between）：陪玩列可收缩以容纳长昵称，数量、价格两列不压缩
  summaryColumns: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }, summaryColumn: { flexShrink: 0, gap: 4 }, summaryColumnCompanion: { flexShrink: 1, minWidth: 0 },
  summaryDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: "#DEDEE0", paddingTop: 12 },
  detail: { backgroundColor: "#F7F7F7", borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16, gap: 8 },
  // 指定派单明细：各陪玩师块之间只靠分割线加上内边距分隔，不再叠加行间距
  detailStack: { gap: 0 },
  detailTitle: { color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  cardFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 26 }, time: { color: "#656566", fontSize: 12 }, button: { borderRadius: 999, backgroundColor: "#FE1F4C", paddingHorizontal: 12, paddingVertical: 4 }, buttonText: { color: "#FFFFFF", fontSize: 12, lineHeight: 18, fontWeight: "500" },
});
