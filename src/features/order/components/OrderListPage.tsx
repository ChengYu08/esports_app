import { queryClient } from "@/core/query/query-client";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { useIsOffline } from "@/shared/hooks/use-is-offline";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { CachedImage } from "@/shared/ui/CachedImage";
import { cancelQuickMatch, fetchActiveQuickMatch, fetchDispatchActiveQuickMatch, fetchQuickMatchGrabList } from "@/features/match/api/match.api";
import { isQuickMatchActive } from "@/features/match/api/match.types";
import { parseServerDateTime } from "@/shared/time/server-date";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";

import { OrderCard } from "./OrderCard";
import { OwnDispatchCard } from "./OwnDispatchCard";
import { PendingProxyOrders } from "./PendingProxyOrders";
import { useOrderClubNames } from "../hooks/use-order-club-names";
import { useOrderPage } from "../hooks/use-order-page";
import { useOrderForegroundRefresh } from "../hooks/use-order-foreground-refresh";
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
  const [pendingProxyCount, setPendingProxyCount] = useState(0);
  const isCompanion = useAuthStore((state) => state.isCompanion);
  const orders = useOrderPage(scope, filter, enabled && (scope !== "dispatch" || isCompanion));
  const token = useAuthStore((state) => state.accessToken);
  const currentUserId = useAuthStore((state) => state.user?.id);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const ownDispatch = useQuery({ queryKey: ["orders", "own-dispatch", currentUserId], queryFn: ({ signal }) => fetchDispatchActiveQuickMatch(token!, signal), enabled: enabled && scope === "dispatch" && filter === "grabbing" && Boolean(token && currentUserId), refetchInterval: enabled && scope === "dispatch" && filter === "grabbing" ? 10000 : false });
  const refetchOwnDispatch = ownDispatch.refetch;
  // ownData 只按派单人身份过滤；own 再叠加「匹配中且未过期」，倒计时归零即自动消失
  const ownData = scope === "dispatch" && filter === "grabbing" && ownDispatch.data && String(ownDispatch.data.dispatcherUserId) === String(currentUserId) ? ownDispatch.data : null;
  const own = ownData && isQuickMatchActive(ownData) ? ownData : null;
  const grabs = useQuery({ queryKey: ["orders", "own-dispatch-grabs", currentUserId, own?.requestNo], queryFn: () => fetchQuickMatchGrabList(own!.requestNo, token!), enabled: Boolean(enabled && token && own?.requestNo), refetchInterval: enabled && own ? 5000 : false });
  // 卡片展示期间每秒刷新本地时钟：驱动倒计时展示与到期自动隐藏
  const [now, setNow] = useState(() => Date.now());
  const ownRequestNo = own?.requestNo;
  const ownExpireTime = own?.expireTime;
  useEffect(() => {
    if (!own) {
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [own]);
  const ownCountdownSec = ownExpireTime ? Math.max(0, Math.floor((parseServerDateTime(ownExpireTime) - now) / 1000)) : null;
  // 本地已判定过期但缓存仍是匹配中：立即拉取后端最新状态，并同步发单记录列表
  const expirySyncedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ownData || own || ownData.status !== "MATCHING") {
      return;
    }
    if (expirySyncedRef.current === ownData.requestNo) {
      return;
    }
    expirySyncedRef.current = ownData.requestNo;
    void refetchOwnDispatch();
    void queryClient.invalidateQueries({ queryKey: ["proxy-orders"] });
  }, [ownData, own, refetchOwnDispatch]);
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
      if (!active || !token || !currentUserId || (scope === "dispatch" && !isCompanion)) {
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
    }, [active, token, currentUserId, scope, filter, isCompanion]),
  );
  // refetch/fetchNextPage 在 react-query 中是稳定引用，解构后作为依赖可让 memo 长效命中
  const refetchOrders = orders.refetch;
  useOrderForegroundRefresh(enabled && Boolean(token && currentUserId), refetchOrders);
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
    if (scope !== "dispatch" || isCompanion) { refetchOrders(); }
    if (scope === "dispatch") { refetchOwnDispatch(); }
  }, [refetchOrders, scope, isCompanion, refetchOwnDispatch]);
  const ownGameIcon = own?.gameName ? gameIconsByName.get(own.gameName) ?? undefined : undefined;
  // 卡片点击进派单进度页（携带过期时间供匹配页恢复倒计时）
  const openOwnDispatchProgress = useCallback(() => {
    if (!ownRequestNo) {
      return;
    }
    router.push({ pathname: "/match/matching/[requestNo]", params: { requestNo: ownRequestNo, ...(ownExpireTime ? { expireTime: ownExpireTime } : {}) } });
  }, [ownRequestNo, ownExpireTime]);
  const openCancelPrompt = useCallback(() => setCancelVisible(true), []);
  const confirmCancelDispatch = async () => {
    if (!own || !token || cancelling) { return; }
    setCancelling(true);
    try {
      const current = await fetchDispatchActiveQuickMatch(token);
      if (!current || current.requestNo !== own.requestNo || !isQuickMatchActive(current)) { setCancelVisible(false); await ownDispatch.refetch(); showToast("派单状态已变化，请刷新后重试"); return; }
      const latestGrabs = await fetchQuickMatchGrabList(own.requestNo, token);
      if (latestGrabs.length > 0) { setCancelVisible(false); await grabs.refetch(); showToast("已有陪玩抢单，请查看派单进度"); return; }
      if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(currentUserId)) { setCancelVisible(false); return; }
      await cancelQuickMatch(own.requestNo, token);
      setCancelVisible(false);
      await Promise.all([ownDispatch.refetch(), queryClient.invalidateQueries({ queryKey: ["proxy-orders"] })]);
      showToast("已取消派单");
    } catch (error) { showToast(error instanceof Error ? error.message : "取消派单失败，请稍后重试"); }
    finally { setCancelling(false); }
  };
  return (
    <View style={styles.screen}>
      <FlatList
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 80 + insets.bottom },
        ]}
        data={items}
        ListHeaderComponent={<>
          {scope === "place" && (filter === "all" || filter === "inProgress") ? <PendingProxyOrders active={enabled} onCountChange={setPendingProxyCount} /> : null}
          {
          matching ? (
            <Pressable style={styles.matchCard} onPress={() => router.push({ pathname: "/match/matching/[requestNo]", params: { requestNo: matching.requestNo, ...(matching.expireTime ? { expireTime: matching.expireTime } : {}) } })}>
              <View style={styles.matchHeader}><Text style={styles.matchTitle}>代客派单</Text><Text style={styles.matchStatus}>匹配中</Text></View>
              <View style={styles.matchGame}>{matching.gameName && gameIconsByName.get(matching.gameName) ? <CachedImage source={{ uri: gameIconsByName.get(matching.gameName)! }} style={styles.matchGameIcon} /> : null}<Text style={styles.matchGameText}>{[matching.gameName, matching.modeName, matching.levelName, matching.serviceName].filter(Boolean).join(" / ")}</Text></View>
              <Text style={styles.matchText}>数量：{matching.quantity ?? 1} {matching.billingUnitName || "小时"}</Text>
              <Text style={styles.matchAction}>查看派单进度</Text>
            </Pressable>
          ) : own ? (
            <OwnDispatchCard
              item={own}
              countdownSec={ownCountdownSec}
              gameIcon={ownGameIcon}
              canCancel={grabs.isSuccess && grabs.data.length === 0}
              cancelling={cancelling}
              onPress={openOwnDispatchProgress}
              onCancel={openCancelPrompt}
            />
          ) : null}</>}
        ItemSeparatorComponent={OrderSeparator}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={matching || own || (scope === "place" && (filter === "all" || filter === "inProgress") && pendingProxyCount > 0) ? null : listEmpty}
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
      <AppPrompt visible={cancelVisible} title="取消派单" message="确定取消该派单吗？" cancelText="再想想" confirmText="取消派单" onCancel={() => { if (!cancelling) { setCancelVisible(false); } }} onConfirm={confirmCancelDispatch} />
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
