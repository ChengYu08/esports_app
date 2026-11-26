import { useAuthStore } from "@esports/auth";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { parseServerDateTime } from "@/shared/time/server-date";
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { showToast } from "@/shared/ui/app-toast";
import { useOrderForegroundRefresh } from "../hooks/use-order-foreground-refresh";
import { refreshOrdersForRemoteChange } from "../order-query";
import { fetchTransferTasks, respondToTransferTask, type TransferTask } from "../order-transfer.api";
import { mapTransferTaskCard, transferTaskKey } from "../order-transfer";
import type { OrderActionKey } from "../order.types";
import { formatPaymentCountdown } from "../payment-countdown";
import { OrderCard } from "./OrderCard";

export type TransferTaskTarget = { transferId?: string; orderId?: string; orderNo?: string };
type Decision = "accept" | "reject";

function matchesTarget(task: TransferTask, target: TransferTaskTarget) {
  if (target.transferId) {
    return task.transferId === target.transferId;
  }
  if (target.orderId) {
    return task.orderId === target.orderId;
  }
  return Boolean(target.orderNo && task.orderNo === target.orderNo);
}

export const OrderTransferTaskList = memo(function OrderTransferTaskList({
  active, target, gameIconsByName,
}: { active: boolean; target?: TransferTaskTarget; gameIconsByName: ReadonlyMap<string, string | null> }) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const insets = useSafeAreaInsets();
  const enabled = active && Boolean(token && userId);
  const listRef = useRef<FlashListRef<TransferTask>>(null);
  const handledTarget = useRef<TransferTaskTarget>(undefined);
  const submitting = useRef(false);
  const [busyKey, setBusyKey] = useState<string>();
  const [laidOut, setLaidOut] = useState(false);
  const [highlightedKey, setHighlightedKey] = useState<string>();
  const tasks = useInfiniteQuery({
    queryKey: ["orders", "transfer", userId],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => fetchTransferTasks(pageParam, token as string, signal),
    getNextPageParam: (last, pages) => last.hasMore ? pages.length + 1 : undefined,
    enabled,
    refetchOnMount: "always",
  });
  const { refetch, fetchNextPage, hasNextPage, isFetching, isError } = tasks;
  const items = useMemo(() => {
    const unique = new Map<string, TransferTask>();
    for (const page of tasks.data?.pages ?? []) {
      for (const item of page.items) {
        unique.set(transferTaskKey(item), item);
      }
    }
    return Array.from(unique.values());
  }, [tasks.data]);
  const refresh = useCallback(() => {
    void refetch({ cancelRefetch: false });
  }, [refetch]);
  useOrderForegroundRefresh(enabled, refetch);
  useFocusEffect(useCallback(() => {
    if (enabled) {
      refresh();
    }
  }, [enabled, refresh]));

  useEffect(() => {
    if (!enabled || !target || handledTarget.current === target || isFetching || isError || !tasks.data) {
      return;
    }
    // 合并列表里同一转单可以有历史和待接记录，通知优先定位当前待接任务。
    const pendingIndex = items.findIndex((task) => task.taskStatus === "PENDING" && matchesTarget(task, target));
    const index = pendingIndex >= 0 ? pendingIndex : items.findIndex((task) => matchesTarget(task, target));
    if (index === -1) {
      if (hasNextPage) {
        void fetchNextPage({ cancelRefetch: false });
      } else {
        handledTarget.current = target;
        showToast("该转单任务已结束或不可接单");
      }
      return;
    }
    if (laidOut) {
      const frame = requestAnimationFrame(() => {
        handledTarget.current = target;
        setHighlightedKey(transferTaskKey(items[index]));
        void listRef.current?.scrollToIndex({ index, animated: false });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [enabled, target, isFetching, isError, tasks.data, items, hasNextPage, fetchNextPage, laidOut]);

  const respond = useCallback(async (task: TransferTask, decision: Decision) => {
    if (!token || submitting.current || task.taskStatus !== "PENDING" || (decision === "reject" && task.canReject === false)) {
      return;
    }
    if (Date.now() >= parseServerDateTime(task.expireTime)) {
      showToast("该转单任务已超时");
      refresh();
      return;
    }
    submitting.current = true;
    setBusyKey(transferTaskKey(task));
    try {
      await respondToTransferTask(decision, task, token);
      if (useAuthStore.getState().user?.id !== userId) {
        return;
      }
      showToast(decision === "accept" ? "已接受订单，订单已进入「我的接单」" : "已拒绝接单");
      if (decision === "accept") {
        router.push({ pathname: "/order/[id]", params: { id: task.orderId, scope: "accept", selectTransferTeam: "1" } });
      }
    } catch (failure) {
      if (useAuthStore.getState().user?.id === userId) {
        showToast(failure instanceof Error ? failure.message : "转单操作失败，请刷新后重试");
      }
    } finally {
      if (useAuthStore.getState().user?.id === userId) {
        void refreshOrdersForRemoteChange([task.orderId]);
      }
      submitting.current = false;
      setBusyKey(undefined);
    }
  }, [token, userId, refresh]);

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetching) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [fetchNextPage, hasNextPage, isFetching]);
  const renderItem = useCallback(({ item }: { item: TransferTask }) => {
    const key = transferTaskKey(item);
    return <TransferTaskCard task={item} active={enabled} highlighted={highlightedKey === key} busy={busyKey === key}
      disabled={Boolean(busyKey)} gameIconUri={item.gameName ? gameIconsByName.get(item.gameName) : undefined}
      onRespond={respond} onExpire={refresh} />;
  }, [enabled, highlightedKey, busyKey, gameIconsByName, respond, refresh]);

  return (
    <View style={styles.list} onLayout={() => setLaidOut(true)}>
      <FlashList
        ref={listRef}
        data={items}
        keyExtractor={transferTaskKey}
        renderItem={renderItem}
        ItemSeparatorComponent={TaskSeparator}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 80 + insets.bottom }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        onRefresh={refresh}
        refreshing={tasks.isRefetching}
        ListEmptyComponent={tasks.isLoading ? <LoadingState /> : (
          <ListFallbackState kind={tasks.isError ? "loadFailed" : "empty"}
            message={tasks.isError ? undefined : "暂无转单任务"} onRetry={refresh} />
        )}
        ListFooterComponent={items.length > 0 ? (
          <PaginationFooter loading={tasks.isFetchingNextPage} hasMore={hasNextPage} pageCount={tasks.data?.pages.length}
            failed={tasks.isFetchNextPageError} onRetry={loadMore} />
        ) : null}
      />
    </View>
  );
});

function TaskSeparator() {
  return <View style={styles.separator} />;
}

const TransferTaskCard = memo(function TransferTaskCard({ task, active, highlighted, busy, disabled, gameIconUri, onRespond, onExpire }: {
  task: TransferTask; active: boolean; highlighted: boolean; busy: boolean; disabled: boolean;
  gameIconUri?: string | null;
  onRespond: (task: TransferTask, decision: Decision) => void; onExpire: () => void;
}) {
  const pending = task.taskStatus === "PENDING";
  const deadline = parseServerDateTime(task.expireTime);
  const [now, setNow] = useState(Date.now);
  const expired = pending && now >= deadline;
  useEffect(() => {
    if (!active || !pending || expired || !Number.isFinite(deadline)) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [active, pending, deadline, expired]);
  useEffect(() => {
    if (active && expired) {
      onExpire();
    }
  }, [active, deadline, expired, onExpire]);

  const card = useMemo(() => mapTransferTaskCard(task, expired), [task, expired]);
  const act = useCallback((_: typeof card, action: OrderActionKey) => {
    if (action === "transferAccept" || action === "transferReject") {
      onRespond(task, action === "transferAccept" ? "accept" : "reject");
    }
  }, [task, onRespond]);
  const openDetail = useCallback(() => {
    if (task.taskStatus === "ACCEPTED") {
      router.push({ pathname: "/order/[id]", params: { id: task.orderId, scope: "accept" } });
      return;
    }
    router.push({ pathname: "/order/transfer-task", params: {
      transferId: task.transferId, roundId: task.roundId, taskStatus: task.taskStatus,
    } });
  }, [task.orderId, task.transferId, task.roundId, task.taskStatus]);
  return <OrderCard item={card} scope="dispatch" active={active} highlighted={highlighted} gameIcon={gameIconUri ? { uri: gameIconUri } : undefined}
    actionPending={busy} actionsDisabled={disabled} onAction={act} onPress={openDetail}
    transferCountdown={pending && !expired && Number.isFinite(deadline) ? formatPaymentCountdown(deadline, now) : undefined} />;
});

const styles = StyleSheet.create({
  list: { flex: 1 },
  separator: { height: 8 },
});
