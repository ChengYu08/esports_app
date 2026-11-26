import { buildAfterSalePayload } from "@/features/order/after-sale-card";
import {
  computeFreeStarAmount,
  computeFreeSubmitAmount,
  computeOrderPayableStars,
} from "@/features/order/free-amount";
import { imageSourceUri } from "@/features/order/order-detail-format";
import {
  invalidateOrderQueries,
  refreshOrderAfterAction,
} from "@/features/order/order-query";
import {
  acceptOrder,
  cancelOrder,
  completeOrder,
  fetchAfterSaleMembers,
  fetchMultiCompanionCandidates,
  freeOrderService,
  rejectOrder,
  selectMultiCompanions,
  startOrderService,
  type AfterSaleMember,
  type MultiCompanionCandidate,
} from "@/features/order/order.api";
import { needsMultiCompanionSelect } from "@/features/order/multi-companion";
import { canRunOrderAction } from "@/features/order/order-permissions";
import { clearOrderReviewSnapshot } from "@/features/order/order-review-cache";
import { canReselectTransferTeam, transferBlocksFulfillment } from "../order-transfer";
import type { OrderAction, OrderItemModel } from "@/features/order/order.types";
import { requireLogin } from "@/shared/navigation/require-login";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useCallback, useRef, useState } from "react";

type OrderDetailScope = "accept" | "place";

type Args = {
  order: OrderItemModel | undefined;
  scope: OrderDetailScope;
  refetch: () => Promise<unknown>;
};

/** 订单详情页全部交互流：取消/完成/拒绝/免单/评价/售后/聊天 */
export function useOrderDetailActions({ order, scope, refetch }: Args) {
  const token = useAuthStore((state) => state.accessToken);
  const currentUser = useAuthStore((state) => state.user);
  const [cancelPromptVisible, setCancelPromptVisible] = useState(false);
  const [completePromptVisible, setCompletePromptVisible] = useState(false);
  const [afterSaleVisible, setAfterSaleVisible] = useState(false);
  const [afterSaleMembers, setAfterSaleMembers] = useState<AfterSaleMember[]>(
    [],
  );
  const [afterSaleLoading, setAfterSaleLoading] = useState(false);
  const [multiSelectVisible, setMultiSelectVisible] = useState(false);
  const [multiSelectMode, setMultiSelectMode] = useState<"start" | "transfer">("start");
  const [multiSelectCandidates, setMultiSelectCandidates] = useState<
    MultiCompanionCandidate[]
  >([]);
  const [multiSelectLoading, setMultiSelectLoading] = useState(false);
  const multiSelectRequest = useRef(0);
  const [actionPrompt, setActionPrompt] = useState<"reject" | "free" | null>(
    null,
  );
  const [actionPending, setActionPending] = useState(false);
  const [prompt, setPrompt] = useState<{
    title: string;
    message: string;
  } | null>(null);

  // 列表接口在操作后常返回旧状态，以详情为准就地刷新缓存中的该单再刷新详情。
  const syncAfterMutation = async () => {
    if (!order || !token) {
      return;
    }
    if (currentUser?.id) {
      await refreshOrderAfterAction(order.id, token, currentUser.id);
    } else {
      await invalidateOrderQueries(order.id);
    }
    await refetch();
  };

  const handleChat = (companion?: { userId: string; nickname?: string; headImage?: string; clubId?: number }) => {
    if (!order) return;
    if (!requireLogin()) return;
    const chatUserId =
      scope === "accept" ? order.buyerUserId : companion?.userId ?? order.receiverUserId;
    if (!chatUserId || chatUserId === "0") {
      setPrompt({
        title: "暂时无法聊天",
        message: "订单暂无接单者信息，请稍后重试",
      });
      return;
    }
    router.push({
      pathname: "/chat/[id]",
      params: {
        id: chatUserId,
        title: companion ? companion.nickname || "陪玩师" : order.sellerName,
        avatar: companion ? companion.headImage || "" : imageSourceUri(order.sellerAvatar),
        clubId: companion?.clubId ? String(companion.clubId) : !companion && order.clubId ? String(order.clubId) : "",
      },
    });
  };

  const copyOrderNumber = async () => {
    if (!order) {
      return;
    }
    const orderNumber = order.orderNo ?? order.id;
    try {
      await Clipboard.setStringAsync(orderNumber);
      showToast("订单编号已复制");
    } catch {
      showToast("复制失败，请稍后重试");
    }
  };

  const orderId = order?.id;
  const openMultiSelect = useCallback((mode: "start" | "transfer") => {
    if (!orderId || !token) {
      return;
    }
    setMultiSelectMode(mode);
    setMultiSelectVisible(true);
    setMultiSelectLoading(true);
    setMultiSelectCandidates([]);
    const request = ++multiSelectRequest.current;
    void fetchMultiCompanionCandidates(orderId, token)
      .then((candidates) => {
        if (request === multiSelectRequest.current) {
          setMultiSelectCandidates(candidates);
        }
      })
      .catch(() => {
        if (request === multiSelectRequest.current) {
          showToast("获取可选陪玩失败，请稍后重试");
        }
      })
      .finally(() => {
        if (request === multiSelectRequest.current) {
          setMultiSelectLoading(false);
        }
      });
  }, [orderId, token]);

  const runAcceptAction = async (action: OrderAction["key"]) => {
    if (!order || !token || !canRunOrderAction(order, useAuthStore.getState().user?.id, scope)
      || transferBlocksFulfillment(order.orderTransferInfo)) {
      return;
    }
    if (action === "reject" || action === "free") {
      setActionPrompt(action);
      return;
    }
    if (action === "complete") {
      setCompletePromptVisible(true);
      return;
    }
    // 一单多陪且参与陪玩未选满：先弹选人弹窗，确认后再开始服务
    if (action === "start" && needsMultiCompanionSelect(order)) {
      openMultiSelect("start");
      return;
    }
    setActionPending(true);
    try {
      if (action === "accept") await acceptOrder(order.id, token);
      if (action === "start") await startOrderService(order.id, token);
      await syncAfterMutation();
      showToast("操作成功");
    } catch (error) {
      setPrompt({
        title: "订单操作失败",
        message: error instanceof Error ? error.message : "请稍后重试",
      });
    } finally {
      setActionPending(false);
    }
  };

  /** 普通开始服务流程在选人后启动订单，转入订单只提交组队名单。 */
  const confirmMultiCompanions = async (userIds: number[]) => {
    if (!order || !token || actionPending || !canRunOrderAction(order, useAuthStore.getState().user?.id, scope)) {
      return;
    }
    if (transferBlocksFulfillment(order.orderTransferInfo) || (multiSelectMode === "transfer" && !canReselectTransferTeam(order))) {
      throw new Error("订单状态已更新，请刷新后重试");
    }
    setActionPending(true);
    try {
      await selectMultiCompanions(order.id, userIds, token);
      if (multiSelectMode === "start") {
        await startOrderService(order.id, token);
      }
      setMultiSelectVisible(false);
      showToast(multiSelectMode === "transfer" ? "组队已更新" : "操作成功");
      syncAfterMutation().catch(() => {
        showToast("操作已成功，列表刷新失败，请稍后刷新");
      });
    } finally {
      setActionPending(false);
    }
  };

  const runFreeOrder = async (freeHours?: number) => {
    if (!order || !token || actionPending || !canRunOrderAction(order, useAuthStore.getState().user?.id, scope)) {
      return;
    }
    if (freeHours == null) {
      return;
    }
    const starAmount = computeFreeStarAmount(order, freeHours);
    if (
      starAmount == null ||
      starAmount <= 0 ||
      freeHours > order.quantity ||
      starAmount > computeOrderPayableStars(order)
    ) {
      return;
    }
    // 免单金额口径：活动订单按原价退款基数折算，普通订单维持时长×单价计算值
    const freeAmount = computeFreeSubmitAmount(order, starAmount, freeHours);
    setActionPending(true);
    try {
      await freeOrderService(order.id, freeAmount, token);
      setActionPrompt(null);
      showToast("免单成功");
      syncAfterMutation().catch(() => {
        showToast("操作已成功，列表刷新失败，请稍后刷新");
      });
    } finally {
      setActionPending(false);
    }
  };

  const handleDetailAction = async (action: OrderAction) => {
    if (!order) {
      return;
    }
    if (scope === "accept") {
      await runAcceptAction(action.key);
      return;
    }
    if (action.key === "cancel") setCancelPromptVisible(true);
    else if (action.key === "complete") setCompletePromptVisible(true);
    else if (action.key === "afterSales") {
      if (order.clubId == null) {
        void useAppConfirm.getState().confirm({
          title: "暂无法申请售后",
          message: "缺少俱乐部信息，无法申请售后",
        });
        return;
      }
      setAfterSaleVisible(true);
      if (token) {
        setAfterSaleLoading(true);
        void fetchAfterSaleMembers(order.clubId, token)
          .then(setAfterSaleMembers)
          .catch(() => setAfterSaleMembers([]))
          .finally(() => setAfterSaleLoading(false));
      } else setAfterSaleMembers([]);
    } else if (action.key === "review") {
      // 对齐 PC openReviewModal：后台已删除评价时不给入口，并清掉本机旧快照防止再回显
      if (order.reviewDeleted) {
        clearOrderReviewSnapshot(order.orderNo || "");
        return;
      }
      // 评价是独立路由页：已评只读回显、未评进入填写，评价内容由评价页自行拉取
      router.push({
        pathname: "/order-review",
        params: {
          kind: "order",
          id: String(order.id),
          orderNo: order.orderNo || "",
          reviewId: order.reviewId ? String(order.reviewId) : "",
          readonly: order.reviewExists ? "1" : "0",
        },
      });
    } else if (action.key === "reorder") {
      router.push({
        pathname: "/profile",
        params: {
          clubId: String(order.clubId || ""),
          userId: String(order.receiverUserId || ""),
          reorderGame: order.gameName,
          reorderMode: order.gameModeName ?? "",
          reorderLevel: order.gameLevelName ?? "",
          reorderService: order.orderServiceName ?? "",
          reorderQuantity: String(order.quantity),
        },
      });
    }
  };

  const confirmCancelOrder = () => {
    setCancelPromptVisible(false);
    if (!order || !token || !canRunOrderAction(order, useAuthStore.getState().user?.id, scope)) {
      return;
    }
    void cancelOrder(String(order.id), token)
      .then(syncAfterMutation)
      .catch((error) => {
        setPrompt({
          title: "取消订单失败",
          message: error instanceof Error ? error.message : "请稍后重试",
        });
      });
  };

  /** 下单方视角的完成订单：走确认弹窗后仅失效缓存并刷新详情 */
  const confirmCompletePlace = () => {
    setCompletePromptVisible(false);
    if (!order || !token || !canRunOrderAction(order, useAuthStore.getState().user?.id, scope)) {
      return;
    }
    void completeOrder(order.id, token)
      .then(async () => {
        await invalidateOrderQueries(order.id);
        await refetch();
      })
      .catch((error) =>
        setPrompt({
          title: "完成订单失败",
          message: error instanceof Error ? error.message : "请稍后重试",
        }),
      );
  };

  /** 双方共用的完成服务：提交错误交给抽屉内提示，避免 iOS 原生弹窗叠加。 */
  const confirmCompleteAccept = async () => {
    if (!order || !token || actionPending || !canRunOrderAction(order, useAuthStore.getState().user?.id, scope)) {
      return;
    }
    setActionPending(true);
    try {
      await completeOrder(order.id, token);
      setCompletePromptVisible(false);
      showToast("订单已完成");
      // 完成已成功，刷新失败不能再误报提交失败或阻塞抽屉关闭。
      syncAfterMutation().catch(() => {
        showToast("订单已完成，列表刷新失败，请稍后刷新");
      });
    } finally {
      setActionPending(false);
    }
  };

  const confirmRejectOrder = () => {
    const action = actionPrompt;
    setActionPrompt(null);
    if (!order || !token || !action || !canRunOrderAction(order, useAuthStore.getState().user?.id, scope)) {
      return;
    }
    setActionPending(true);
    void rejectOrder(order.id, token)
      .then(async () => {
        await syncAfterMutation();
        showToast("操作成功");
      })
      .catch((error) =>
        setPrompt({
          title: "拒绝失败",
          message: error instanceof Error ? error.message : "请稍后重试",
        }),
      )
      .finally(() => setActionPending(false));
  };

  const contactAfterSaleMember = (member: AfterSaleMember) => {
    if (!order) {
      return;
    }
    setAfterSaleVisible(false);
    const payload = buildAfterSalePayload(order, member.userId);
    router.push({
      pathname: "/chat/[id]",
      params: {
        id: String(member.userId),
        title: member.nickname || "售后客服",
        avatar: member.headImage || "",
        clubId: order.clubId ? String(order.clubId) : "",
        afterSale: JSON.stringify(payload),
      },
    });
  };

  return {
    prompt,
    setPrompt,
    actionPending,
    cancelPromptVisible,
    setCancelPromptVisible,
    completePromptVisible,
    setCompletePromptVisible,
    actionPrompt,
    setActionPrompt,
    afterSaleVisible,
    setAfterSaleVisible,
    afterSaleMembers,
    afterSaleLoading,
    multiSelectVisible,
    multiSelectMode,
    openMultiSelect,
    setMultiSelectVisible,
    multiSelectCandidates,
    multiSelectLoading,
    confirmMultiCompanions,
    handleChat,
    copyOrderNumber,
    handleDetailAction,
    runFreeOrder,
    confirmCancelOrder,
    confirmCompletePlace,
    confirmCompleteAccept,
    confirmRejectOrder,
    contactAfterSaleMember,
  };
}
