import { PRIVATE_GIFT_MOCK_ENABLED, useMockWallet, type WalletCurrency } from "@/features/gift/gift.mock";
import { usePullToRefresh } from "@/shared/hooks/use-pull-to-refresh";
import { EmptyState, ErrorState } from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { useAuthStore } from "@esports/auth";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { companionManagementApi } from "../api/companion-management.api";
import { walletNextPage } from "../api/companion-management.contract";
import { chargeRecordsNextPage, fetchChargeRecords } from "../api/recharge.api";
import { WalletTransactionCard, type WalletTransaction } from "../components/WalletTransactionCard";
import { useManagementAccount } from "../hooks/use-companion-management";

const categories = [
  { value: "diamond", label: "钻石" },
  { value: "bamboo", label: "竹子" },
] as const;

const filters = ["全部", "收入", "支出"] as const;
type WalletFilter = (typeof filters)[number];

export default function WalletDetailsScreen() {
  const params = useLocalSearchParams<{ currency?: string }>();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const token = useAuthStore((state) => state.accessToken);
  const account = useManagementAccount();
  const mockWallet = useMockWallet(account.context.userId);
  const [currency, setCurrency] = useState<WalletCurrency>(params.currency === "bamboo" ? "bamboo" : "diamond");
  const [filter, setFilter] = useState<WalletFilter>("全部");
  const diamond = currency === "diamond";
  const unit = diamond ? "钻石" : "竹子";
  const mockEnabled = PRIVATE_GIFT_MOCK_ENABLED && Boolean(token && account.context.userId);
  const diamondQuery = useInfiniteQuery({
    queryKey: ["pay", "chargeRecords", token],
    initialPageParam: 1,
    queryFn: ({ signal, pageParam }) => fetchChargeRecords(token!, pageParam, undefined, signal),
    getNextPageParam: (last, _pages, page) => chargeRecordsNextPage(last, page),
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && diamond && Boolean(token) && focused,
    staleTime: 30_000,
  });
  const bambooQuery = useInfiniteQuery({
    queryKey: [...account.queryKey, "ledger", undefined],
    initialPageParam: 1,
    queryFn: ({ signal, pageParam }) => companionManagementApi.walletPage(account.token, pageParam, undefined, signal),
    getNextPageParam: (last, _pages, page) => walletNextPage(last, page),
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && !diamond && account.enabled && focused,
    staleTime: 30_000,
  });

  const query = diamond ? diamondQuery : bambooQuery;
  const canView = Boolean(token && (mockEnabled || diamond || account.enabled));
  const rows = mockEnabled
    ? mockWallet.transactions.filter((entry) => entry.currency === currency).map((entry) => ({
      ...entry, orderId: entry.id, timestamp: formatLocalTime(entry.timestamp),
    }))
    : diamond
      ? (diamondQuery.data?.pages.flatMap((page) => page.records?.map((entry) => ({
        ...formatServerTransaction(entry),
        type: entry.remark?.trim() || "-",
      })) ?? []) ?? [])
      : (bambooQuery.data?.pages.flatMap((page) => page.records?.map((entry) => ({
        ...formatServerTransaction(entry),
        type: entry.transactionTypeDesc?.trim() || entry.remark?.trim() || "-",
      })) ?? []) ?? []);
  const visible = rows.filter(({ amount }) => {
    if (filter === "全部") {
      return true;
    }
    return amount !== null && (filter === "收入" ? amount > 0 : amount < 0);
  });
  const pullToRefresh = usePullToRefresh(async () => {
    if (!mockEnabled && canView) {
      if (diamond) {
        await diamondQuery.refetch();
      } else {
        await bambooQuery.refetch();
      }
    }
  });
  const loadMore = () => {
    if (!mockEnabled && !query.isFetching && !query.isError && query.hasNextPage) {
      void query.fetchNextPage();
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="明细" onBack={router.back} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
      <View style={styles.controls}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {categories.map(({ value, label }) => (
            <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: currency === value }} style={styles.tab} onPress={() => {
              setCurrency(value);
              setFilter("全部");
            }}>
              <Text style={[styles.tabLabel, currency === value && styles.tabActive]}>{label}</Text>
              {currency === value ? <View style={styles.indicator} /> : null}
            </Pressable>
          ))}
        </View>
        <View style={styles.filters}>
          {filters.map((value) => (
            <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} style={[styles.filter, value === filter && styles.filterActive]} onPress={() => setFilter(value)}>
              <Text style={[styles.filterLabel, value === filter && styles.filterLabelActive]}>{value}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {canView ? (
        <FlatList<WalletTransaction>
          key={currency}
          data={visible}
          keyExtractor={(entry) => entry.id}
          renderItem={({ item }) => <WalletTransactionCard entry={item} unit={unit} />}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) }]}
          showsVerticalScrollIndicator={false}
          refreshing={pullToRefresh.refreshing}
          onRefresh={mockEnabled ? undefined : pullToRefresh.onRefresh}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={query.isPending && !mockEnabled
            ? <ActivityIndicator color="#FE1F4C" style={styles.loading} />
            : (mockEnabled || (!query.isError && !query.hasNextPage)) ? <EmptyState message="暂无明细" /> : null}
          ListFooterComponent={!mockEnabled && query.isError ? (
            <ErrorState message={query.error.message} onRetry={query.isFetchNextPageError ? query.fetchNextPage : query.refetch} />
          ) : !mockEnabled && query.isFetchingNextPage ? (
            <PaginationFooter loading hasMore />
          ) : !mockEnabled && query.hasNextPage ? (
            <Pressable onPress={loadMore} accessibilityRole="button"><Text style={styles.end}>加载更多</Text></Pressable>
          ) : visible.length > 0 ? (
            <Text style={styles.end}>没有更多啦～</Text>
          ) : null}
        />
      ) : <EmptyState message={token ? (account.unavailable ?? "暂无明细") : "请先登录后查看明细"} />}
    </View>
  );
}

function formatServerTransaction(entry: {
  id: number;
  amount?: number | string;
  balanceAfter?: number | string | null;
  remark?: string;
  relatedOrderNo?: string;
  createTime?: string;
}) {
  const amount = entry.amount == null || entry.amount === "" ? NaN : Number(entry.amount);
  return {
    id: String(entry.id),
    title: entry.remark?.trim() || "-",
    amount: Number.isFinite(amount) ? amount : null,
    orderId: entry.relatedOrderNo?.trim() || "-",
    balanceAfter: entry.balanceAfter,
    timestamp: entry.createTime?.replace("T", " ").slice(0, 16) || "-",
  };
}

function formatLocalTime(timestamp: number) {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F7F7" },
  controls: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  tabs: { flexDirection: "row", gap: 24 },
  tab: { justifyContent: "center", alignItems: "center", minHeight: 42 },
  tabLabel: { color: "#656566", fontSize: 14, lineHeight: 22 },
  tabActive: { color: "#0D0D0F", fontSize: 16, fontWeight: "600" },
  indicator: { position: "absolute", bottom: 4, width: 12, height: 3, borderRadius: 2, backgroundColor: "#FE1F4C" },
  filters: { flexDirection: "row", gap: 12 },
  filter: { paddingHorizontal: 11, minHeight: 26, justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: "transparent", borderRadius: 14, backgroundColor: "#F5F6F7" },
  filterActive: { borderColor: "#FE9DAF", backgroundColor: "#FFF4F7" },
  filterLabel: { fontSize: 12, lineHeight: 18, color: "#656566" },
  filterLabelActive: { color: "#FE1F4C", fontWeight: "500" },
  list: { padding: 12, gap: 8 },
  loading: { paddingVertical: 24 },
  end: { color: "#949499", fontSize: 12, lineHeight: 18, padding: 12, textAlign: "center" },
});
