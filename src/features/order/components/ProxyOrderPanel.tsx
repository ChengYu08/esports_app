import { useAuthStore } from "@esports/auth";
import { Copy16Regular } from "@fluentui/react-native-icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cancelQuickMatch } from "@/features/match/api/match.api";
import { useUserProfileStore } from "@/features/auth/user-profile-store";
import { useHomeGames } from "@/features/home/hooks/use-home-data";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { CachedImage } from "@/shared/ui/CachedImage";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { parseServerDateTime } from "@/shared/time/server-date";
import { fetchDispatchDetail } from "../dispatch.api";
import { proxyBillingLabel, proxyBillingValue, proxyOrderStatus } from "../proxy-order-presentation";
import { fetchProxyOrders, type ProxyFilter, type ProxyOrderRecord } from "../proxy-order.api";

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
    <CachedImage source={person.avatar ? { uri: person.avatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.personAvatar} contentFit="cover" />
    <View style={styles.personText}>
      <Text style={styles.personName} numberOfLines={1}>{name}</Text>
      {id ? <Text style={styles.personId}>（{id}）</Text> : null}
    </View>
  </View>;
}

/** 摘要中的时长由服务端固定拼接，不能视作实际计费单位。 */
function DesignatedSummary({ summary }: { summary: string }) {
  const match = /^(.*?) · (\d+)小时 · (\d+(?:\.\d+)?)钻$/.exec(summary);
  if (!match) {
    return <Text style={styles.detailTitle}>{summary}</Text>;
  }
  return <DesignatedItem name={match[1]} price={match[3]} />;
}

function DesignatedItem({ name, avatar, title, quantity, unit, price }: { name?: string | null; avatar?: string | null; title?: string | null; quantity?: number | null; unit?: string | null; price?: string | number | null }) {
  return <View style={styles.summaryItem}>
    {title ? <Text style={styles.detailTitle}>{title}</Text> : null}
    <View style={styles.summaryColumns}>
      <View style={styles.summaryColumn}><Text style={styles.rowLabel}>陪玩</Text><View style={styles.personRow}><CachedImage source={avatar ? { uri: avatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.personAvatar} /><Text style={styles.personName} numberOfLines={1}>{name || "陪玩"}</Text></View></View>
      <View style={styles.summaryColumn}><Text style={styles.rowLabel}>{proxyBillingLabel(unit)}</Text><Text style={styles.rowValue}>{proxyBillingValue(quantity, unit)}</Text></View>
      <View style={styles.summaryColumn}><Text style={styles.rowLabel}>价格</Text><Text style={styles.rowValue}>{price ?? "—"}</Text></View>
    </View>
  </View>;
}

function Card({ item, now, creator, buyer, gameIcon, onCancel, active, token, userId }: { item: ProxyOrderRecord; now: number; creator: Person; buyer: Person; gameIcon?: string; onCancel: (item: ProxyOrderRecord) => void; active: boolean; token: string | null; userId?: string | number }) {
  const detail = useQuery({
    queryKey: ["proxy-dispatch-detail", userId, item.quickMatchRequestNo],
    queryFn: ({ signal }) => fetchDispatchDetail(item.quickMatchRequestNo!, token!, signal),
    enabled: Boolean(active && token && userId && item.dispatchType === "MATCH" && item.quickMatchRequestNo),
    staleTime: 60_000,
    retry: false,
  });
  const billingUnit = detail.data?.billingUnitName;
  const status = proxyOrderStatus(item, now);
  const remaining = item.expireTime ? Math.max(0, Math.floor((parseServerDateTime(item.expireTime) - now) / 1000)) : NaN;
  const countdown = Number.isFinite(remaining) && remaining > 0 && (status.label === "匹配中" || status.label === "待支付")
    ? ` ${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}` : "";
  const ranks: Record<string, string> = { UNLIMITED: "不限段位", STAR: "星耀", KING: "王者", GLORY: "荣耀王者", PEAK: "巅峰赛" };
  const voices: Record<string, string> = { NONE: "不过音", OPTIONAL: "可试音", MUST: "需通过试音" };
  const requirement = `${ranks[item.rankRequirement || "UNLIMITED"] || "不限段位"} / ${voices[item.voiceRequirement || (item.needVoice ? "MUST" : "NONE")] || "不过音"}`;
  const canCancel = item.dispatchType === "MATCH" && status.filter === "matching" && (item.status === "MATCHING" || item.status === "WAITING_CONFIRM") && Boolean(item.quickMatchRequestNo);
  return <View style={styles.card}>
    <View style={styles.cardHeader}><View style={styles.headerNumber}><Text style={styles.number}>邀请编号：{item.bizNo}</Text><CopyNumber number={item.bizNo} /></View><Text style={[styles.status, status.filter === "matching" && styles.statusActive, status.filter === "paid" && styles.statusPaid]}>{status.label}{countdown}</Text></View>
    <PersonRow label="派单人" person={creator} />
    <PersonRow label="老板" person={buyer} />
    <View style={styles.detail}>
      {item.dispatchType === "MATCH" ? <>
        <View style={styles.gameRow}>{gameIcon ? <CachedImage source={{ uri: gameIcon }} style={styles.gameIcon} /> : null}<Text style={styles.gameTitle}>{[item.gameName, item.modeName, item.levelName, item.serviceName].filter(Boolean).join(" / ") || "—"}</Text></View>
        <Row label="要求" value={requirement} />
        <Row label={proxyBillingLabel(billingUnit)} value={proxyBillingValue(item.quantity, billingUnit)} />
        <Row label="备注" value={item.remark?.trim() || "-"} />
      </> : <>
        {(item.itemSummary ? item.itemSummary.split("；") : ["—"]).map((summary, index) => <View key={`${index}-${summary}`} style={index > 0 ? styles.summaryDivider : undefined}><DesignatedSummary summary={summary} /></View>)}
        <Row label="备注" value={item.remark?.trim() || "-"} />
      </>}
    </View>
    <View style={styles.cardFooter}><Text style={styles.time}>{item.createTime?.replace("T", " ").slice(0, 19) || "—"}</Text>{canCancel ? <Pressable style={styles.button} onPress={() => onCancel(item)}><Text style={styles.buttonText}>取消派单</Text></Pressable> : null}</View>
  </View>;
}

export function ProxyOrderPanel({ filter, active, bottomPadding }: { filter: ProxyFilter; active: boolean; bottomPadding?: number }) {
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;
  const profiles = useUserProfileStore((state) => state.byId);
  const games = useHomeGames(active);
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());
  const [target, setTarget] = useState<ProxyOrderRecord | null>(null);
  const [pending, setPending] = useState(false);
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
      return <Card item={item} now={now} onCancel={setTarget} active={active} token={token} userId={userId}
        gameIcon={games.data?.find((game) => game.name === item.gameName)?.iconUrl || undefined}
        creator={{ id: user?.id, nickname: item.creatorNickname || user?.nickname, avatar: user?.headImage }}
        buyer={{ id: item.buyerUserId, nickname: item.buyerNickname || buyerProfile?.nickname, avatar: buyerProfile?.headImage }} />;
    }}
      contentContainerStyle={{ flexGrow: 1, paddingTop: 8, paddingBottom: insets.bottom + (bottomPadding ?? 80) }}
      ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      ListEmptyComponent={query.isLoading || (query.hasNextPage && !query.isError && !query.isFetchNextPageError) ? <LoadingState /> : <ListFallbackState kind={query.isError || query.isFetchNextPageError ? "loadFailed" : "empty"} message={query.isError || query.isFetchNextPageError ? undefined : "暂无发单记录"} onRetry={query.isFetchNextPageError ? query.fetchNextPage : query.refetch} />}
      ListFooterComponent={items.length ? <PaginationFooter loading={query.isFetchingNextPage} hasMore={query.hasNextPage} pageCount={query.data?.pages.length} failed={query.isFetchNextPageError} onRetry={query.fetchNextPage} /> : null}
      onEndReached={() => { if (query.hasNextPage && !query.isFetching) { query.fetchNextPage(); } }} onEndReachedThreshold={0.35}
      refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={query.refetch} tintColor="#FE1F4C" />} />
    <AppPrompt visible={Boolean(target)} title="取消派单" message="取消后老板将无法支付该派单，确定取消？" cancelText="再想想" confirmText="取消派单" onCancel={() => { if (!pending) { setTarget(null); } }} onConfirm={confirmCancel} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, card: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, headerNumber: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }, number: { flexShrink: 1, fontSize: 14, fontWeight: "500", lineHeight: 22, color: "#0A0A0A" },
  status: { color: "#979799", fontSize: 11, lineHeight: 16, fontWeight: "500" }, statusActive: { color: "#1E5EFF" }, statusPaid: { color: "#FF943D" }, row: { flexDirection: "row", gap: 8, alignItems: "flex-start" }, rowLabel: { minWidth: 36, flexShrink: 0, color: "#999999", fontSize: 12, lineHeight: 18 }, rowValue: { flex: 1, color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 4, minWidth: 0 }, personAvatar: { width: 14, height: 14, borderRadius: 7 }, personText: { flexDirection: "row", flexShrink: 1, alignItems: "center" }, personName: { flexShrink: 1, color: "#0A0A0A", fontSize: 12, lineHeight: 18 }, personId: { flexShrink: 0, color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  gameRow: { flexDirection: "row", alignItems: "center", gap: 6 }, gameIcon: { width: 20, height: 20, borderRadius: 4 }, gameTitle: { flex: 1, color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" }, priceRow: { flexDirection: "row", alignItems: "center", gap: 4, flex: 1 }, price: { color: "#FE1F4C", fontSize: 12, lineHeight: 18, flexShrink: 1 },
  summaryItem: { gap: 8 }, summaryColumns: { flexDirection: "row", gap: 12 }, summaryColumn: { flex: 1, minWidth: 0, gap: 4 }, summaryDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: "#DEDEE0", paddingTop: 12 },
  detail: { backgroundColor: "#F7F7F7", borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16, gap: 8 }, detailTitle: { color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  cardFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 26 }, time: { color: "#656566", fontSize: 12 }, button: { borderRadius: 999, backgroundColor: "#FE1F4C", paddingHorizontal: 12, paddingVertical: 4 }, buttonText: { color: "#FFFFFF", fontSize: 12, lineHeight: 18, fontWeight: "500" },
});
