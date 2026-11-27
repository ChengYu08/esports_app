import { useAuthStore } from "@esports/auth";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { CardPage } from "./CardPage";
import { CARD_QUERY_KEY, nextCardPage, panxiangCardApi } from "./panxiang-card.api";
import { diamond } from "./panxiang-card";

const recordLabels: Record<string, string> = {
  PURCHASE: "盼享卡购买",
  RECHARGE: "盼享卡续充",
  ORDER_CONSUME: "订单消费",
  FREE_REFUND: "订单退款",
  CARD_REFUND: "退卡",
};

export default function PanxiangCardRecordsScreen() {
  const { userCardId, name } = useLocalSearchParams<{ userCardId?: string; name?: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const enabled = Boolean(token && userCardId);
  const detail = useQuery({
    queryKey: [...CARD_QUERY_KEY, "detail", token, userCardId],
    enabled,
    queryFn: ({ signal }) => panxiangCardApi.detail(userCardId!, token!, signal),
  });
  const query = useInfiniteQuery({
    queryKey: [...CARD_QUERY_KEY, "records", token, userCardId],
    enabled,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => panxiangCardApi.records(userCardId!, pageParam, token!, signal),
    getNextPageParam: nextCardPage,
  });
  const records = query.data?.pages.flatMap((page) => page.records) ?? [];

  function loadMore() {
    if (query.hasNextPage && !query.isFetching) {
      return query.fetchNextPage();
    }
  }

  function refresh() {
    detail.refetch();
    query.refetch();
  }

  return (
    <CardPage title="盼享卡明细">
      <FlatList
        data={records}
        keyExtractor={(record) => String(record.id)}
        contentContainerStyle={styles.list}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={enabled ? refresh : undefined}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        ListHeaderComponent={enabled ? (
          <View style={styles.row}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.title, styles.cardName]}>{detail.data?.cardName || name || "盼享卡"}</Text>
            {detail.data ? <Text style={[styles.body, styles.balance]}>余额 {diamond(detail.data.balance)} 钻石</Text> : null}
          </View>
        ) : null}
        ListEmptyComponent={
          query.isLoading ? <LoadingState /> :
            query.isError ? <ErrorState onRetry={refresh} /> :
              <EmptyState message={enabled ? "暂无卡明细" : "盼享卡不可用"} />
        }
        renderItem={({ item }) => {
          const amount = diamond(item.changeAmount);
          return (
            <View style={styles.row}>
              <View style={styles.record}>
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.title}>{item.typeDesc || recordLabels[item.type ?? ""] || item.type || "卡明细"}</Text>
                {item.createTime ? <Text style={styles.body}>{item.createTime.replace("T", " ").slice(0, 19)}</Text> : null}
                {item.sourceInfo ? <Text numberOfLines={1} ellipsizeMode="tail" style={styles.body}>{item.sourceInfo}</Text> : null}
                {item.bizOrderNo ? <Text numberOfLines={1} ellipsizeMode="tail" style={styles.body}>单号 {item.bizOrderNo}</Text> : null}
              </View>
              <View style={styles.amount}>
                <Text style={[styles.title, amount > 0 && styles.income]}>{amount > 0 ? "+" : ""}{amount}</Text>
                <Text style={styles.body}>余额 {diamond(item.balanceAfter)}</Text>
              </View>
            </View>
          );
        }}
        ListFooterComponent={records.length > 0 ? (
          <PaginationFooter loading={query.isFetchingNextPage} hasMore={query.hasNextPage} pageCount={query.data?.pages.length} failed={query.isFetchNextPageError} onRetry={loadMore} />
        ) : null}
      />
    </CardPage>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, padding: 14, backgroundColor: "#FFFFFF", borderRadius: 10 },
  cardName: { flex: 1, minWidth: 0 },
  balance: { flexShrink: 0 },
  record: { flex: 1, minWidth: 0, gap: 3 },
  amount: { flexShrink: 0, alignItems: "flex-end", gap: 3 },
  title: { color: "#0D0D0F", fontSize: 14, fontWeight: "600" },
  body: { color: "#656566", fontSize: 12 },
  income: { color: "#0F8754" },
});
