import { fetchGiftWalletDetails, nextGiftPage, type WalletCurrency } from "@/features/gift/gift.api";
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

import { WalletTransactionCard, type WalletTransaction } from "../components/WalletTransactionCard";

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
  const userId = useAuthStore((state) => state.user?.id);
  const [currency, setCurrency] = useState<WalletCurrency>(params.currency === "bamboo" ? "bamboo" : "diamond");
  const [filter, setFilter] = useState<WalletFilter>("全部");
  const diamond = currency === "diamond";
  const unit = diamond ? "钻石" : "竹子";
  const currencyCode = diamond ? "DIAMOND" : "BAMBOO";
  const direction = filter === "收入" ? "INCOME" : filter === "支出" ? "EXPENSE" : "ALL";
  const canView = Boolean(token && userId);
  const query = useInfiniteQuery({
    queryKey: ["gift", "wallet-details", token, currencyCode, direction, diamond ? "all" : "available"],
    initialPageParam: 1,
    queryFn: ({ signal, pageParam }) => fetchGiftWalletDetails(token!, currencyCode, direction, pageParam, signal),
    getNextPageParam: nextGiftPage,
    enabled: canView && focused,
  });
  const visible = query.data?.pages.flatMap((page, pageIndex) => page.records?.map((entry, index) => {
    const amount = Number(entry.amountChange);
    const type = entry.typeLabel || walletTypes[entry.type] || "其他";
    return {
      id: `${pageIndex}:${index}:${entry.time}`,
      type,
      sourceInfo: entry.sourceInfo,
      orderNo: entry.orderNo,
      amount: Number.isFinite(amount) ? Math.abs(amount) * (entry.direction === "EXPENSE" ? -1 : 1) : null,
      timestamp: entry.time?.replace("T", " ").slice(0, 16) || "-",
    };
  }) ?? []) ?? [];
  const pullToRefresh = usePullToRefresh(async () => {
    if (canView) {
      await query.refetch();
    }
  });
  const loadMore = () => {
    if (!query.isFetching && !query.isError && query.hasNextPage) {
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
          onRefresh={pullToRefresh.onRefresh}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={query.isPending
            ? <ActivityIndicator color="#FE1F4C" style={styles.loading} />
            : !query.isError && !query.hasNextPage ? <EmptyState message="暂无明细" /> : null}
          ListFooterComponent={query.isError ? (
            <ErrorState message={query.error.message} onRetry={query.isFetchNextPageError ? query.fetchNextPage : query.refetch} />
          ) : query.isFetchingNextPage ? (
            <PaginationFooter loading hasMore />
          ) : query.hasNextPage ? (
            <Pressable onPress={loadMore} accessibilityRole="button"><Text style={styles.end}>加载更多</Text></Pressable>
          ) : visible.length > 0 ? (
            <Text style={styles.end}>没有更多啦～</Text>
          ) : null}
        />
      ) : <EmptyState message="请先登录后查看明细" />}
    </View>
  );
}

const walletTypes: Record<string, string> = {
  GIFT_EXPENSE: "送礼支出",
  GIFT_REWARD: "收礼入账",
  BAMBOO_EXCHANGE: "竹子兑换",
  RECHARGE: "钻石充值",
  WITHDRAW: "竹子提现",
  GIFT_REFUND: "礼物退款",
  ORDER_PAYMENT: "订单支付",
  ORDER_REFUND: "订单退款",
  ORDER_SETTLEMENT: "订单结算",
  ORDER_SETTLEMENT_DEDUCTION: "订单结算扣减",
};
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
