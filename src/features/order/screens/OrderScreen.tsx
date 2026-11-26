import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { useAuthStore } from "@esports/auth";
import Animated, { useEvent, useSharedValue } from "react-native-reanimated";
import { createHorizontalSwipeLock } from "@/shared/ui/horizontal-swipe-lock";
import { HorizontalSwipePriorityContext } from "@/shared/ui/HorizontalSwipePriority";
import { createPagerSelection } from "@/shared/ui/pager-selection";
import PagerView from "react-native-pager-view";
import {
  router,
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StarPaymentPrompt } from "../components/StarPaymentPrompt";

import { useHomeGames } from "@/features/home/hooks/use-home-data";
import { grabQuickMatchAndEnterAudition } from "@/features/match/grab-quick-match-flow";
import { useCustomerServiceEntry } from "@/features/mine/hooks/use-customer-service-entry";
import { buildAfterSalePayload } from "../after-sale-card";
import { OrderAfterSaleSheet } from "../components/OrderAfterSaleSheet";
import { OrderMultiCompanionSheet } from "../components/OrderMultiCompanionSheet";
import { ExamOrderPanel } from "../components/ExamOrderPanel";
import { OrderListPage } from "../components/OrderListPage";
import { OrderTransferApplySheet } from "../components/OrderTransferApplySheet";
import { OrderTransferTaskList, type TransferTaskTarget } from "../components/OrderTransferTaskList";
import { OrderCompleteConfirmSheet } from "../components/OrderCompleteConfirmSheet";
import { OrderFreeConfirmFlow } from "../components/OrderFreeConfirmFlow";
import { OrderHeader } from "../components/OrderHeader";
import { FILTER_BAR_HEIGHT, FilterPills } from "../components/FilterPills";
import { OrderFilterBarLayer, OrderTopTabs } from "../components/OrderTopTabs";
import { fetchDispatchDetail } from "../dispatch.api";
import {
  computeFreeStarAmount,
  computeFreeSubmitAmount,
  computeOrderPayableStars,
} from "../free-amount";
import { useExpiryRefetch } from "../hooks/use-expiry-refetch";
import { useOrderTransferApplication } from "../hooks/use-order-transfer-application";
import {
  multiCompanionNeedSelect,
  needsMultiCompanionSelect,
} from "../multi-companion";
import {
  afterOrderPaidOpenChat,
  afterQuickMatchPaidOpenRoom,
  afterProxyMatchPaidInviteChannel,
} from "../notify-order-paid";
import {
  invalidateOrderQueries,
  refreshOrderAfterAction,
} from "../order-query";
import {
  acceptOrder,
  cancelOrder as cancelOrderRequest,
  completeOrder as completeOrderRequest,
  fetchAfterSaleMembers,
  fetchMultiCompanionCandidates,
  freeOrderService,
  rejectOrder,
  selectMultiCompanions,
  startOrderService,
  type AfterSaleMember,
  type MultiCompanionCandidate,
} from "../order.api";
import type {
  OrderActionKey,
  OrderFilter,
  OrderItemModel,
  OrderScope,
} from "../order.types";
import { getPaymentDeadline } from "../payment-countdown";
import { canRunOrderAction } from "../order-permissions";
import type { ExamOrderFilter, ExamRole } from "../exam-order-query";
import {
  buildOrderTopTabs,
  defaultScopeFilter,
  matchOrderTopTab,
  type OrderTopTab,
} from "../order-top-tabs";

const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

export default function OrderScreen({ onBack }: { onBack?: () => void }) {
  const focused = useIsFocused();
  const games = useHomeGames(focused);
  const gameIconsByName = useMemo(() => {
    const icons = new Map<string, string | null>();
    for (const game of games.data ?? []) {
      if (!game.name || !game.iconUrl) {
        continue;
      }
      icons.set(game.name, icons.has(game.name) ? null : game.iconUrl);
    }
    return icons;
  }, [games.data]);
  const gameIconsById = useMemo(() => new Map((games.data ?? []).filter((game) => game.iconUrl).map((game) => [String(game.id), game.iconUrl!])), [games.data]);
  const insets = useSafeAreaInsets();
  const {
    scope: requestedScope, examRole: requestedExamRole, transferId, transferOrderId, transferOrderNo, transferRequestId,
  } = useLocalSearchParams<{
    scope?: string; examRole?: string; transferId?: string; transferOrderId?: string; transferOrderNo?: string; transferRequestId?: string;
  }>();
  const isCompanion = useAuthStore((state) => state.isCompanion);
  const isExaminer = useAuthStore((state) => state.user?.positions?.some((position) => position.code === "EXAMINER") ?? false);
  const isReception = useAuthStore((state) => state.user?.positions?.some((position) => position.code === "CLUB_SERVICE") ?? false);
  const token = useAuthStore((state) => state.accessToken);
  const currentUser = useAuthStore((state) => state.user);
  const currentUserId = currentUser?.id;
  // 顶部一级 tab：派单中心/我的接单/考官订单/我的订单/考生订单，与 pager 页一一对应
  const topTabs = useMemo(() => buildOrderTopTabs(isCompanion, isExaminer, isReception), [isCompanion, isExaminer, isReception]);
  const [examRole, setExamRole] = useState<ExamRole | null>(null);
  const [transferTarget, setTransferTarget] = useState<TransferTaskTarget>();
  const { transferApplyId, openTransferApplication, closeTransferApplication } = useOrderTransferApplication();
  const [selectedScope, setSelectedScope] = useState<OrderScope>(() => (isCompanion || isReception ? "dispatch" : "place"));
  // 每个范围独立记忆筛选，切走再切回不丢状态
  const [scopeFilters, setScopeFilters] = useState<Record<OrderScope, OrderFilter>>(() => ({
    dispatch: "grabbing",
    accept: "all",
    place: "all",
  }));
  const scope = selectedScope === "accept" && !isCompanion ? "place" : selectedScope === "dispatch" && !isCompanion && !isReception ? "place" : selectedScope;
  const { openCustomerService } = useCustomerServiceEntry();
  const activeTab = matchOrderTopTab(topTabs, examRole, scope);
  const activeIndex = activeTab ? topTabs.indexOf(activeTab) : 0;
  const pagerProgress = useSharedValue(0);
  const onPageScroll = useEvent<{ eventName: string; position: number; offset: number }>((event) => {
    "worklet";
    if (event.eventName.endsWith("onPageScroll")) {
      pagerProgress.value = event.position + event.offset;
    }
  }, ["onPageScroll"]);
  const pagerRef = useRef<PagerView>(null);
  const pagerIndexRef = useRef(0);
  const [pagerSelection] = useState(createPagerSelection);
  const setPagerEnabled = useCallback((enabled: boolean) => {
    pagerRef.current?.setScrollEnabled(enabled);
  }, []);
  const [swipeLock] = useState(createHorizontalSwipeLock);
  const setSwipeLocked = useCallback((owner: symbol, acquire: boolean) => {
    const changed = acquire ? swipeLock.acquire(owner) : swipeLock.release(owner);
    if (changed) {
      setPagerEnabled(!acquire);
    }
  }, [setPagerEnabled, swipeLock]);
  // 已访问一级 tab 保留挂载状态，相邻 tab 提前挂载以支持跟手滑动
  const [mountedTabs, setMountedTabs] = useState<Record<string, boolean>>({});
  const selectTopTab = useCallback((tab: OrderTopTab) => {
    setMountedTabs((current) => (current[tab.key] ? current : { ...current, [tab.key]: true }));
    if (tab.kind === "exam") {
      setExamRole(tab.role);
      return;
    }
    setExamRole(null);
    setSelectedScope(tab.scope);
  }, []);
  const changeScopeFilter = useCallback((scopeKey: OrderScope, filter: OrderFilter) => {
    setScopeFilters((current) => (current[scopeKey] === filter ? current : { ...current, [scopeKey]: filter }));
    if (scopeKey === "dispatch" && filter !== "transfer") {
      setTransferTarget(undefined);
    }
  }, []);
  // 考核订单筛选栏在 header 叠层中承载，面板只消费筛选值，每个角色独立记忆
  const [examFilters, setExamFilters] = useState<Record<ExamRole, ExamOrderFilter>>(() => ({
    EXAMINER: "all",
    EXAMINEE: "all",
  }));
  const changeExamFilter = useCallback((role: ExamRole, filter: ExamOrderFilter) => {
    setExamFilters((current) => (current[role] === filter ? current : { ...current, [role]: filter }));
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (requestedScope === "dispatch" && isCompanion) {
        setExamRole(null);
        setSelectedScope("dispatch");
        changeScopeFilter("dispatch", "transfer");
        setTransferTarget(transferId || transferOrderId || transferOrderNo
          ? { transferId, orderId: transferOrderId, orderNo: transferOrderNo, requestId: transferRequestId }
          : undefined);
        router.setParams({ scope: undefined, transferId: undefined, transferOrderId: undefined, transferOrderNo: undefined, transferRequestId: undefined });
        return;
      }
      if (requestedScope === "place" || (requestedScope === "accept" && isCompanion)) {
        const scopeKey = requestedScope as OrderScope;
        setExamRole(null);
        setSelectedScope(scopeKey);
        // 直达入口重置该范围筛选，对齐原跳转行为
        changeScopeFilter(scopeKey, defaultScopeFilter(scopeKey));
        router.setParams({ scope: undefined });
      }
      // 消息通知「去查看」等入口带 examRole 进来：直达对应考核订单 tab
      if (requestedExamRole === "EXAMINER" || requestedExamRole === "EXAMINEE") {
        setExamRole(requestedExamRole);
        router.setParams({ examRole: undefined });
      }
    }, [requestedScope, requestedExamRole, isCompanion, changeScopeFilter, transferId, transferOrderId, transferOrderNo, transferRequestId]),
  );
  useEffect(() => {
    if (activeIndex >= 0 && pagerIndexRef.current !== activeIndex) {
      pagerIndexRef.current = activeIndex;
      pagerSelection.request(activeIndex);
      pagerRef.current?.setPage(activeIndex);
    }
  }, [activeIndex, pagerSelection]);
  // 支付到期错峰补拉以当前范围的列表为界；离开订单页或切范围时取消未完成的补拉
  const expiryRefetchKey = useMemo(
    () => ["orders", scope, scopeFilters[scope], currentUserId],
    [scope, scopeFilters, currentUserId],
  );
  const { trigger: handlePaymentExpired, clear: clearExpiryRefetch } = useExpiryRefetch(expiryRefetchKey);
  useFocusEffect(
    useCallback(
      () => () => {
        clearExpiryRefetch();
      },
      [clearExpiryRefetch],
    ),
  );
  const [rejectTarget, setRejectTarget] = useState<OrderItemModel | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const pendingOrderRef = useRef<string | null>(null);
  // 评价是独立路由页（/order-review），跳相册/预览即普通页面压栈，无需收起/恢复
  const [cancelTarget, setCancelTarget] = useState<OrderItemModel | null>(null);
  const [completeTarget, setCompleteTarget] = useState<OrderItemModel | null>(
    null,
  );
  const [completePromptVisible, setCompletePromptVisible] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [afterSaleTarget, setAfterSaleTarget] = useState<OrderItemModel | null>(
    null,
  );
  const [afterSaleMembers, setAfterSaleMembers] = useState<AfterSaleMember[]>(
    [],
  );
  const [afterSaleLoading, setAfterSaleLoading] = useState(false);
  const [payTarget, setPayTarget] = useState<OrderItemModel | null>(null);
  const [freeTarget, setFreeTarget] = useState<OrderItemModel | null>(null);
  const [freeSubmitting, setFreeSubmitting] = useState(false);
  const [multiSelectTarget, setMultiSelectTarget] =
    useState<OrderItemModel | null>(null);
  const [multiSelectCandidates, setMultiSelectCandidates] = useState<
    MultiCompanionCandidate[]
  >([]);
  const [multiSelectLoading, setMultiSelectLoading] = useState(false);
  const [multiSelectSubmitting, setMultiSelectSubmitting] = useState(false);
  const [prompt, setPrompt] = useState<{
    title: string;
    message: string;
    confirmText?: string;
  } | null>(null);

  // 用 useCallback 固定回调引用，保证 OrderCard 的 memo 不被每次渲染的新闭包击穿
  const handleOrderAction = useCallback(
    async (item: OrderItemModel, action: OrderActionKey) => {
      if (!canRunOrderAction(item, useAuthStore.getState().user?.id)) {
        return;
      }
      if (action === "transferApply") {
        await openTransferApplication(item.id);
        return;
      }
      if (action === "pay") {
        const deadline = getPaymentDeadline(item);
        if (deadline !== null && Date.now() >= deadline) {
          // 已过支付截止时间：服务端自动关单有秒级延迟，刷新列表取已取消状态
          showToast("订单支付已超时");
          handlePaymentExpired();
          return;
        }
        setPayTarget(item);
        return;
      }
      if (action === "cancel") setCancelTarget(item);
      if (action === "complete") {
        setCompleteTarget(item);
        setCompletePromptVisible(true);
      }
      if (action === "free") setFreeTarget(item);
      if (action === "reject") {
        setRejectTarget(item);
        return;
      }
      if (action === "grab" && item.requestNo && token) {
        if (pendingOrderRef.current) return;
        pendingOrderRef.current = item.id;
        setPendingOrderId(item.id);
        try {
          // 与抢单条同一条流程：需要试音的订单抢单成功后直接进试音房
          const result = await grabQuickMatchAndEnterAudition(item.requestNo);
          if (result.status === "failed") showToast(result.message);
        } finally {
          pendingOrderRef.current = null;
          setPendingOrderId(null);
        }
      }
      // 一单多陪且参与陪玩未选满：先弹选人弹窗，确认后再开始服务
      if (action === "start" && needsMultiCompanionSelect(item) && token) {
        setMultiSelectTarget(item);
        setMultiSelectCandidates([]);
        setMultiSelectLoading(true);
        void fetchMultiCompanionCandidates(item.id, token)
          .then(setMultiSelectCandidates)
          .catch(() => {
            setMultiSelectCandidates([]);
            showToast("获取可选陪玩失败，请稍后重试");
          })
          .finally(() => setMultiSelectLoading(false));
        return;
      }
      if ((action === "accept" || action === "start") && token) {
        if (pendingOrderRef.current) return;
        pendingOrderRef.current = item.id;
        setPendingOrderId(item.id);
        let actionSucceeded = false;
        try {
          if (action === "accept") await acceptOrder(item.id, token);
          if (action === "start") await startOrderService(item.id, token);
          actionSucceeded = true;
          if (currentUser?.id) {
            // 列表接口此时可能仍返回旧状态，以详情为准就地替换该单卡片。
            await refreshOrderAfterAction(item.id, token, currentUser.id);
          } else {
            await invalidateOrderQueries(item.id);
          }
        } catch (error) {
          setPrompt({
            title: actionSucceeded ? "订单已更新" : "订单操作失败",
            message: actionSucceeded
              ? "状态刷新失败，请下拉刷新订单列表"
              : error instanceof Error
                ? error.message
                : "请稍后重试",
          });
        } finally {
          pendingOrderRef.current = null;
          setPendingOrderId(null);
        }
      }
      if (action === "afterSales") {
        if (item.clubId == null) {
          void useAppConfirm.getState().confirm({
            title: "暂无法申请售后",
            message: "缺少俱乐部信息，无法申请售后",
          });
          return;
        }
        setAfterSaleTarget(item);
        if (token && item.clubId) {
          setAfterSaleLoading(true);
          void fetchAfterSaleMembers(item.clubId, token)
            .then(setAfterSaleMembers)
            .catch(() => setAfterSaleMembers([]))
            .finally(() => setAfterSaleLoading(false));
        } else setAfterSaleMembers([]);
      }
      if (action === "review") {
        // 评价是独立路由页：已评只读回显、未评进入填写，评价内容由评价页自行拉取
        router.push({
          pathname: "/order-review",
          params: {
            kind: "order",
            id: String(item.id),
            orderNo: item.orderNo || "",
            reviewId: item.reviewId ? String(item.reviewId) : "",
            readonly: item.reviewExists ? "1" : "0",
          },
        });
      }
      if (action === "reorder")
        router.push({
          pathname: "/profile",
          params: {
            clubId: String(item.clubId || ""),
            userId: String(item.receiverUserId || ""),
            reorderGame: item.gameName,
            reorderMode: item.gameModeName ?? "",
            reorderLevel: item.gameLevelName ?? "",
            reorderService: item.orderServiceName ?? "",
            reorderQuantity: String(item.quantity),
          },
        });
    },
    [token, currentUser, handlePaymentExpired, openTransferApplication],
  );

  /** 一单多陪选人确认：提交参与陪玩后立即开始服务，就地刷新该单卡片 */
  const confirmMultiCompanions = async (userIds: number[]) => {
    const target = multiSelectTarget;
    if (!target || !token || multiSelectSubmitting || !canRunOrderAction(target, useAuthStore.getState().user?.id)) {
      return;
    }
    setMultiSelectSubmitting(true);
    try {
      await selectMultiCompanions(target.id, userIds, token);
      await startOrderService(target.id, token);
      setMultiSelectTarget(null);
      showToast("操作成功");
      const refresh = currentUser?.id
        ? refreshOrderAfterAction(target.id, token, currentUser.id)
        : invalidateOrderQueries(target.id);
      refresh.catch(() => {
        showToast("操作已成功，列表刷新失败，请稍后刷新");
      });
    } finally {
      setMultiSelectSubmitting(false);
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget || !token || pendingOrderRef.current) {
      return;
    }
    if (!canRunOrderAction(rejectTarget, useAuthStore.getState().user?.id)) {
      return;
    }
    if (useAuthStore.getState().accessToken !== token) {
      setRejectTarget(null);
      showToast("登录状态已变化，请重新操作");
      return;
    }
    const target = rejectTarget;
    setRejectTarget(null);
    pendingOrderRef.current = target.id;
    setPendingOrderId(target.id);
    let rejected = false;
    try {
      await rejectOrder(target.id, token);
      rejected = true;
      if (currentUser?.id) {
        await refreshOrderAfterAction(target.id, token, currentUser.id);
      } else {
        await invalidateOrderQueries(target.id);
      }
    } catch (error) {
      setPrompt({
        title: rejected ? "订单已更新" : "拒绝订单失败",
        message: rejected
          ? "状态刷新失败，请下拉刷新订单列表"
          : error instanceof Error
            ? error.message
            : "请稍后重试",
      });
    } finally {
      pendingOrderRef.current = null;
      setPendingOrderId(null);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget || !token || !canRunOrderAction(cancelTarget, useAuthStore.getState().user?.id)) {
      return;
    }
    const target = cancelTarget;
    setCancelTarget(null);
    try {
      await cancelOrderRequest(target.id, token);
      if (currentUser?.id) {
        // 取消后列表接口可能仍返回旧状态，以详情为准就地替换该单卡片。
        await refreshOrderAfterAction(target.id, token, currentUser.id);
      } else {
        await invalidateOrderQueries(target.id);
      }
    } catch (error) {
      setPrompt({
        title: "取消订单失败",
        message: error instanceof Error ? error.message : "请稍后重试",
      });
    }
  };

  const confirmComplete = async () => {
    if (!completeTarget || !token || completing) {
      return;
    }
    if (!canRunOrderAction(completeTarget, useAuthStore.getState().user?.id)) {
      return;
    }
    const target = completeTarget;
    setCompleting(true);
    try {
      await completeOrderRequest(target.id, token);
      setCompletePromptVisible(false);
      showToast("订单已完成");
      // 缓存刷新不占用提交状态；提交失败由确认抽屉在内部展示。
      const refresh = currentUser?.id
        ? refreshOrderAfterAction(target.id, token, currentUser.id)
        : invalidateOrderQueries(target.id);
      refresh.catch(() => {
        showToast("订单已完成，列表刷新失败，请稍后刷新");
      });
    } finally {
      setCompleting(false);
    }
  };

  const confirmFree = async (freeHours?: number) => {
    if (!freeTarget || !token || freeSubmitting) {
      return;
    }
    if (!canRunOrderAction(freeTarget, useAuthStore.getState().user?.id)) {
      return;
    }
    if (freeHours == null) {
      return;
    }
    const target = freeTarget;
    const starAmount = computeFreeStarAmount(target, freeHours);
    if (
      starAmount == null ||
      starAmount <= 0 ||
      freeHours > target.quantity ||
      starAmount > computeOrderPayableStars(target)
    ) {
      return;
    }
    // 免单金额口径：活动订单按原价退款基数折算，普通订单维持时长×单价计算值
    const freeAmount = computeFreeSubmitAmount(target, starAmount, freeHours);
    setFreeSubmitting(true);
    try {
      await freeOrderService(target.id, freeAmount, token);
      setFreeTarget(null);
      showToast("免单成功");
      const refresh = currentUser?.id
        ? refreshOrderAfterAction(target.id, token, currentUser.id)
        : invalidateOrderQueries(target.id);
      refresh.catch(() => {
        showToast("操作已成功，列表刷新失败，请稍后刷新");
      });
    } finally {
      setFreeSubmitting(false);
    }
  };

  // 点击卡片跳转：签名接收 item，保持稳定引用以配合 OrderCard 的 memo
  const handleOrderPress = useCallback(
    (order: OrderItemModel) => {
      if (order.requestNo && (order.scope ?? scope) === "dispatch") {
        router.push(`/order/dispatch/${encodeURIComponent(order.requestNo)}`);
      } else {
        router.push(`/order/${order.id}?scope=${order.scope ?? scope}`);
      }
    },
    [scope],
  );

  const shouldMountTab = useCallback(
    (tab: OrderTopTab) =>
      Boolean(mountedTabs[tab.key]) || Math.abs(topTabs.indexOf(tab) - activeIndex) <= 1,
    [mountedTabs, topTabs, activeIndex],
  );
  const onPageSelected = useCallback(
    (event: { nativeEvent: { position: number } }) => {
      const index = event.nativeEvent.position;
      if (!pagerSelection.select(index)) {
        return;
      }
      pagerIndexRef.current = index;
      const tab = topTabs[index];
      if (tab) {
        selectTopTab(tab);
      }
    },
    [pagerSelection, topTabs, selectTopTab],
  );

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <View style={[styles.stickyHeader, { paddingTop: insets.top }]}>
        {onBack ? <OrderHeader onBack={onBack} /> : null}
        <OrderTopTabs
          tabs={topTabs}
          progress={pagerProgress}
          activeKey={activeTab?.key}
          onSelect={selectTopTab}
        />
        {/* 二级筛选栏区域高度恒定：每个 tab 一层，透明度与标题同款渐隐渐显，避免滑动中重叠/跳变 */}
        <View style={styles.filterBarArea}>
          {topTabs.map((tab) =>
            shouldMountTab(tab) ? (
              <OrderFilterBarLayer
                key={tab.key}
                index={topTabs.indexOf(tab)}
                progress={pagerProgress}
                interactive={tab.key === activeTab?.key}
              >
                {tab.kind === "scope" ? (
                  <FilterPills<OrderFilter>
                    items={tab.filters}
                    value={scopeFilters[tab.scope]}
                    onChange={(nextFilter) => changeScopeFilter(tab.scope, nextFilter)}
                  />
                ) : (
                  <FilterPills<ExamOrderFilter>
                    items={tab.filters}
                    value={examFilters[tab.role]}
                    onChange={(nextFilter) => changeExamFilter(tab.role, nextFilter)}
                  />
                )}
              </OrderFilterBarLayer>
            ) : null,
          )}
        </View>
      </View>
      <HorizontalSwipePriorityContext.Provider value={setSwipeLocked}>
        <AnimatedPagerView
          ref={pagerRef}
          style={styles.paneContainer}
          initialPage={0}
          onPageScroll={onPageScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>}
          onPageScrollStateChanged={(event) => {
            if (event.nativeEvent.pageScrollState === "dragging") {
              pagerSelection.beginDrag();
            }
          }}
          onPageSelected={onPageSelected as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageSelected"]>}
        >
          {topTabs.map((tab) => (
            <View key={tab.key} style={styles.pane} collapsable={false}>
              {tab.kind === "scope" && shouldMountTab(tab) && (() => {
                const filter = scopeFilters[tab.scope];
                if (tab.scope === "dispatch" && filter === "transfer") {
                  return <OrderTransferTaskList key={currentUserId} active={focused && tab.key === activeTab?.key}
                    target={transferTarget} gameIconsByName={gameIconsByName} />;
                }
                return <OrderListPage
                  scope={tab.scope}
                  filter={filter}
                  active={tab.key === activeTab?.key}
                  focused={focused}
                  pendingOrderId={pendingOrderId}
                  gameIconsByName={gameIconsByName}
                  onAction={handleOrderAction}
                  onOrderPress={handleOrderPress}
                  onPaymentExpired={handlePaymentExpired}
                />;
              })()}
              {tab.kind === "exam" && shouldMountTab(tab) && (
                <ExamOrderPanel
                  role={tab.role}
                  active={focused && tab.key === activeTab?.key}
                  filter={examFilters[tab.role]}
                  onFilterChange={(nextFilter) => changeExamFilter(tab.role, nextFilter)}
                  gameIconsById={gameIconsById}
                  gameIconsByName={gameIconsByName}
                />
              )}
            </View>
          ))}
        </AnimatedPagerView>
      </HorizontalSwipePriorityContext.Provider>
      {transferApplyId && token && currentUserId ? (
        <OrderTransferApplySheet key={`${currentUserId}:${transferApplyId}`} orderId={transferApplyId} onClose={closeTransferApplication} />
      ) : null}
      <AppPrompt
        visible={Boolean(rejectTarget)}
        title="拒绝订单"
        message="拒绝后订单将直接关闭，是否确认拒绝？"
        cancelText="取消"
        confirmText="确认"
        onCancel={() => setRejectTarget(null)}
        onConfirm={confirmReject}
      />
      <AppPrompt
        visible={Boolean(cancelTarget)}
        title="提示"
        message={`确定取消订单吗，订单号：${cancelTarget?.orderNo ?? cancelTarget?.id ?? ""}`}
        cancelText="取消"
        confirmText="确认"
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => void confirmCancel()}
      />
      <OrderAfterSaleSheet
        visible={Boolean(afterSaleTarget)}
        loading={afterSaleLoading}
        members={afterSaleMembers}
        onClose={() => setAfterSaleTarget(null)}
        onCustomerService={openCustomerService}
        onContact={(member) => {
          const order = afterSaleTarget;
          setAfterSaleTarget(null);
          if (!order) return;
          const payload = buildAfterSalePayload(order, member.userId);
          router.push({
            pathname: "/chat/[id]",
            params: {
              id: String(member.userId),
              title: member.nickname || "售后客服",
              avatar: member.headImage || "",
              afterSale: JSON.stringify(payload),
            },
          });
        }}
      />
      <OrderMultiCompanionSheet
        visible={Boolean(multiSelectTarget)}
        needSelect={
          multiSelectTarget ? multiCompanionNeedSelect(multiSelectTarget) : 1
        }
        candidates={multiSelectCandidates}
        loading={multiSelectLoading}
        submitting={multiSelectSubmitting}
        onClose={() => setMultiSelectTarget(null)}
        onConfirm={confirmMultiCompanions}
      />
      {completeTarget ? (
        <OrderCompleteConfirmSheet
          visible={completePromptVisible}
          order={completeTarget}
          buyerName={
            scope === "place" ? currentUser?.nickname || "老板" : undefined
          }
          buyerAvatar={
            scope === "place"
              ? currentUser?.headImage
                ? { uri: currentUser.headImage }
                : require("../../../../assets/images/avatar_default.webp")
              : undefined
          }
          companionName={
            completeTarget.receiverName ||
            (scope === "place"
              ? completeTarget.sellerName
              : currentUser?.nickname) ||
            "陪玩师"
          }
          companionAvatar={
            completeTarget.receiverAvatar ??
            (scope === "accept" && currentUser?.headImage
              ? { uri: currentUser.headImage }
              : undefined)
          }
          serviceTime={(
            completeTarget.serviceStartTime ||
            completeTarget.serviceEndTime ||
            completeTarget.createTime ||
            "-"
          )
            .replace("T", " ")
            .slice(0, 19)}
          loading={completing}
          onClose={() => {
            if (!completing) {
              setCompletePromptVisible(false);
            }
          }}
          onConfirm={confirmComplete}
        />
      ) : null}
      {freeTarget ? (
        <OrderFreeConfirmFlow
          order={freeTarget}
          companionName={
            freeTarget.receiverName || currentUser?.nickname || "陪玩师"
          }
          companionAvatar={
            freeTarget.receiverAvatar ??
            (scope === "accept" && currentUser?.headImage
              ? { uri: currentUser.headImage }
              : undefined)
          }
          loading={freeSubmitting}
          onClose={() => {
            if (!freeSubmitting) {
              setFreeTarget(null);
            }
          }}
          onConfirm={confirmFree}
        />
      ) : null}
      <StarPaymentPrompt
        key={payTarget?.id ?? "none"}
        item={payTarget}
        token={token}
        onClose={() => {
          const target = payTarget;
          // 关闭支付弹窗只结束本次支付，取消订单由订单卡片的独立操作处理。
          setPayTarget(null);
          if (target?.requestNo && token) {
            showToast("请在订单创建后5分钟内完成支付");
          }
        }}
        onPaid={() => {
          const paid = payTarget;
          setPayTarget(null);
          if (paid?.id && token && currentUser?.id) {
            // 支付成功后以详情为准就地刷新该单卡片，避免列表接口延迟仍显示待支付。
            void refreshOrderAfterAction(paid.id, token, currentUser.id);
          } else {
            void invalidateOrderQueries();
          }
          if (paid?.receiverUserId) {
            const companionUserId = String(paid.receiverUserId);
            if (paid.requestNo && token) {
              fetchDispatchDetail(paid.requestNo, token)
                .then((detail) => {
                  if (detail.publishType === "RECEPTION") {
                    return afterProxyMatchPaidInviteChannel({ companionUserIds: [companionUserId], token });
                  }
                  if (detail.needVoice === false) {
                    return afterQuickMatchPaidOpenRoom({
                      companionUserIds: [companionUserId],
                      token,
                    });
                  }
                  return afterOrderPaidOpenChat({
                    companionUserIds: [companionUserId],
                    token,
                    chat: {
                      id: companionUserId,
                      title: paid.receiverName || "用户聊天",
                    },
                  });
                })
                .catch(() => {
                  showToast(
                    "支付成功，但派单信息查询失败，请手动进入语聊房邀请陪玩",
                  );
                });
              return;
            }
            void afterOrderPaidOpenChat({
              companionUserIds: [companionUserId],
              token,
              chat: {
                id: companionUserId,
                title: paid.receiverName || "用户聊天",
                avatar:
                  paid.receiverAvatar && "uri" in paid.receiverAvatar
                    ? String(paid.receiverAvatar.uri)
                    : undefined,
              },
            });
          } else {
            setPrompt({
              title: "支付成功",
              message: "订单已支付，可在订单页面查看进度",
            });
          }
        }}
      />
      <AppPrompt
        visible={Boolean(prompt)}
        title={prompt?.title}
        message={prompt?.message ?? ""}
        onConfirm={() => setPrompt(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F7F7" },
  stickyHeader: { backgroundColor: "#FFFFFF" },
  filterBarArea: { height: FILTER_BAR_HEIGHT, overflow: "hidden" },
  paneContainer: { flex: 1 },
  pane: { flex: 1 },
});
