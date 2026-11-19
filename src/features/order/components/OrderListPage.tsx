import { queryClient } from "@/core/query/query-client";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { memo, useCallback, useMemo } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { useIsOffline } from "@/shared/hooks/use-is-offline";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { CachedImage } from "@/shared/ui/CachedImage";
import { fetchActiveQuickMatch } from "@/features/match/api/match.api";
import { isQuickMatchActive } from "@/features/match/api/match.types";

import { OrderCard } from "./OrderCard";
import { useOrderClubNames } from "../hooks/use-order-club-names";
import { useOrderPage } from "../hooks/use-order-page";
import type { OrderActionKey, OrderFilter, OrderItemModel, OrderScope } from "../order.types";

type OrderListPageProps = {
  scope: OrderScope;
  filter: OrderFilter;
  /** 是否为 pager 当前页：只有当前页拉取数据、跑倒计时 */
  active: boolean;
  focused: boolean;
  pendingOrderId: string | null;
  gameIconsByName: ReadonlyMap<string, string | null>;
  onAction: (item: OrderItemModel, action: OrderActionKey) => void;
  onOrderPress: (order: OrderItemModel) => void;
  onPaymentExpired: () => void;
};

function emptyMessageOf(scope: OrderScope, filter: OrderFilter): string {
  if (scope === "dispatch") {
    return filter === "history" ? "暂无抢单记录" : "暂无可抢需求";
  }
  if (filter === "all") {
    return "暂无订单";
  }
  return `暂无${filter === "inProgress" ? "进行中" : filter === "completed" ? "已完成" : "已取消"}订单`;
}

/** pager 里的单个普通订单列表页：数据拉取、分页、下拉刷新、到期补拉都以本页的 scope+filter 为界。 */
export const OrderListPage = memo(function OrderListPage({
  scope,
  filter,
  active,
  focused,
  pendingOrderId,
  gameIconsByName,
  onAction,
  onOrderPress,
  onPaymentExpired,
}: OrderListPageProps) {
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const enabled = focused && active;
  const orders = useOrderPage(scope, filter, enabled);
  const token = useAuthStore((state) => state.accessToken);
  const currentUserId = useAuthStore((state) => state.user?.id);
  const activeMatch = useQuery({ queryKey: ["orders", "buyer-active-match", currentUserId], queryFn: ({ signal }) => fetchActiveQuickMatch(token!, signal), enabled: enabled && scope === "place" && (filter === "all" || filter === "inProgress") && Boolean(token && currentUserId), refetchInterval: enabled && scope === "place" ? 10000 : false });
  const matching = scope === "place" && (filter === "all" || filter === "inProgress") && activeMatch.data?.publishType === "RECEPTION" && String(activeMatch.data.buyerUserId) === String(currentUserId) && isQuickMatchActive(activeMatch.data) ? activeMatch.data : null;
  // 扁平化结果用 useMemo 固定引用，避免父组件重渲染时生成新数组触发整列表重渲染
  const items = useMemo(
    () => orders.data?.pages.flatMap((page) => page.items) ?? [],
    [orders.data],
  );
  // 列表接口不回俱乐部名，按 companionClubId 批量解析（react-query 缓存，同俱乐部只查一次）。
  const clubNameById = useOrderClubNames(
    useMemo(
      () =>
        items
          .filter((item) => !item.clubName && item.clubId != null)
          .map((item) => Number(item.clubId)),
      [items],
    ),
    enabled,
  );
  // 回到本页 / 滑到本页成为当前页时，对齐原「聚焦即重拉当前筛选」的行为。
  useFocusEffect(
    useCallback(() => {
      if (!active || !token || !currentUserId) {
        return;
      }
      void queryClient.refetchQueries(
        {
          queryKey: ["orders", scope, filter, currentUserId],
          exact: true,
          type: "active",
        },
        { cancelRefetch: false },
      );
    }, [active, token, currentUserId, scope, filter]),
  );
  // refetch/fetchNextPage 在 react-query 中是稳定引用，解构后作为依赖可让 memo 长效命中
  const refetchOrders = orders.refetch;
  const fetchNextPage = orders.fetchNextPage;
  const hasNextPage = orders.hasNextPage;
  const isFetchingNextPage = orders.isFetchingNextPage;
  const emptyMessage = emptyMessageOf(scope, filter);
  const listEmpty = useMemo(() => {
    if (orders.isLoading) {
      return <LoadingState />;
    }
    // 失败/无网络态用组件默认文案，仅空态用业务文案，避免误导
    const kind =
      orders.isError || (offline && orders.data === undefined)
        ? offline
          ? "offline"
          : "loadFailed"
        : "empty";
    return (
      <ListFallbackState
        kind={kind}
        message={kind === "empty" ? emptyMessage : undefined}
        onRetry={() => void refetchOrders()}
      />
    );
  }, [orders.isLoading, orders.isError, orders.data, offline, refetchOrders, emptyMessage]);
  const renderItem = useCallback(
    ({ item }: { item: OrderItemModel }) => (
      <OrderCard
        item={item}
        active={enabled}
        scope={scope}
        gameIcon={
          gameIconsByName.get(item.gameName)
            ? { uri: gameIconsByName.get(item.gameName)! }
            : undefined
        }
        clubName={
          item.clubName ??
          (item.clubId != null ? clubNameById[item.clubId] : undefined)
        }
        actionPending={pendingOrderId === item.id}
        onAction={onAction}
        onPress={onOrderPress}
        onPaymentExpired={onPaymentExpired}
      />
    ),
    [
      clubNameById,
      pendingOrderId,
      onAction,
      onOrderPress,
      onPaymentExpired,
      scope,
      gameIconsByName,
      enabled,
    ],
  );
  const handleEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const handleRefresh = useCallback(() => {
    void refetchOrders();
  }, [refetchOrders]);
  return (
    <View style={styles.screen}>
      <FlatList
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 80 + insets.bottom },
        ]}
        data={items}
        ListHeaderComponent={matching ? <Pressable style={styles.matchCard} onPress={() => router.push({ pathname: "/match/matching/[requestNo]", params: { requestNo: matching.requestNo, ...(matching.expireTime ? { expireTime: matching.expireTime } : {}) } })}><View style={styles.matchHeader}><Text style={styles.matchTitle}>代客派单</Text><Text style={styles.matchStatus}>匹配中</Text></View><View style={styles.matchGame}>{matching.gameName && gameIconsByName.get(matching.gameName) ? <CachedImage source={{ uri: gameIconsByName.get(matching.gameName)! }} style={styles.matchGameIcon} /> : null}<Text style={styles.matchGameText}>{[matching.gameName, matching.modeName, matching.levelName, matching.serviceName].filter(Boolean).join(" / ")}</Text></View><Text style={styles.matchText}>数量：{matching.quantity ?? 1} {matching.billingUnitName || "小时"}</Text><Text style={styles.matchAction}>查看派单进度</Text></Pressable> : null}
        ItemSeparatorComponent={OrderSeparator}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={matching ? null : listEmpty}
        ListFooterComponent={
          items.length > 0 ? (
            <PaginationFooter
              loading={orders.isFetchingNextPage}
              hasMore={orders.hasNextPage}
              pageCount={orders.data?.pages.length}
              failed={orders.isFetchNextPageError}
              onRetry={orders.fetchNextPage}
            />
          ) : null
        }
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.35}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl
            refreshing={orders.isRefetching}
            onRefresh={handleRefresh}
            tintColor="#ff214b"
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
});

function OrderSeparator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingTop: 8 },
  separator: { height: 8 },
  matchCard: { backgroundColor: "white", padding: 16, gap: 8, marginBottom: 8 },
  matchHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  matchTitle: { color: "#0D0D0F", fontSize: 14, fontWeight: "500" },
  matchStatus: { color: "#1E5EFF", fontSize: 12 },
  matchGame: { flexDirection: "row", alignItems: "center", gap: 6 },
  matchGameIcon: { width: 20, height: 20, borderRadius: 4 },
  matchGameText: { flex: 1, color: "#656566", fontSize: 12, lineHeight: 18 },
  matchText: { color: "#656566", fontSize: 12, lineHeight: 18 },
  matchAction: { color: "#FE1F4C", fontSize: 12, alignSelf: "flex-end" },
});
