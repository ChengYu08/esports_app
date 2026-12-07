import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { Checkmark16Regular, ChevronLeft24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import * as Crypto from "expo-crypto";
import { Stack, router, useFocusEffect, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { loadNoGrabLobbyRooms, type NoGrabLobbyRooms } from "@/features/match/no-grab-lobby-rooms";
import { enterNoGrabChannel, isNoGrabChannelDeparture, clearNoGrabChannelDeparture } from "@/features/match/no-grab-room-share";
import type { ChannelRoom } from "@/features/channel/api/channel.api";
import { fetchClubGameServices, fetchQuickMatchDetail, fetchQuickMatchGrabList, fetchQuickMatchPaymentPreview, raiseQuickMatchPrice, selectAndCreateOrder } from "@/features/match/api/match.api";
import {
  isActivityQuickMatch,
  isMultiCompanionRequest,
  isQuickMatchActive,
  type MatchGame,
  type QuickMatchCreatedOrder,
  type QuickMatchGrabItem,
  type QuickMatchPaymentPreview,
  type QuickMatchRequestDetail,
} from "@/features/match/api/match.types";
import { MatchCelebrationOverlay } from "@/features/match/components/MatchCelebrationOverlay";
import { MatchPaySheet } from "@/features/match/components/MatchPaySheet";
import { MatchingGrabListView } from "@/features/match/components/MatchingGrabListView";
import { MatchingWaitingView } from "@/features/match/components/MatchingWaitingView";
import { NoGrabLobbyDialog } from "@/features/match/components/NoGrabLobbyDialog";
import { useQuickMatchSession } from "@/features/match/hooks/use-quick-match-session";
import { usePriorityDispatch } from "@/features/match/hooks/use-priority-dispatch";
import { useNoGrabLobbyGlobalStore } from "@/features/match/no-grab-lobby-global";
import {
  fetchNoGrabReminderDelay,
  hasActiveGrab,
  hasShownNoGrabLobby,
  isNoGrabLobbyHandled,
  isOwnBuyerNoGrabRequest,
  markNoGrabLobbyHandled,
  markNoGrabLobbyShown,
  restoreNoGrabLobbyShown,
  shouldShowNoGrabLobby,
} from "@/features/match/no-grab-lobby-reminder";
import { canRaiseMatchPrice, matchSurchargeEstimate } from "@/features/match/match-surcharge";
import { filterSurchargeInput, isValidSurcharge } from "@/features/order/surcharge";
import { afterOrderPaidOpenChat, afterProxyMatchPaidInviteChannel, afterQuickMatchPaidOpenRoom } from "@/features/order/notify-order-paid";
import { parseServerDateTime } from "@/shared/time/server-date";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";

const SURCHARGE_REMINDER_DELAY_MS = 15_000;
type SurchargeReminder = "disabled" | "shown" | number;
type SurchargeDialog = {
  reminderKey: string;
  previousReminder: SurchargeReminder | undefined;
  reminderChecked: boolean;
  idempotencyKey: string;
  submittedAmount?: number;
};

// 按用户和派单记录本次运行的提醒状态，离开匹配页再返回仍然有效。
const surchargeReminders = new Map<string, SurchargeReminder>();

const bgPublishDark = require("../../../../assets/images/bg_publish_dark.webp");

type MatchMatchingScreenProps = {
  requestNo: string;
  expireTime?: string;
  game?: MatchGame | null;
};

export default function MatchMatchingScreen({
  requestNo,
  expireTime,
  game,
}: MatchMatchingScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const [payVisible, setPayVisible] = useState(false);
  /** 建单前支付明细预览（对齐 PC：先看明细，确认支付才建单） */
  const [payPreview, setPayPreview] = useState<QuickMatchPaymentPreview | null>(null);
  /** 预览时的选择快照，建单与订单匹配均按快照执行 */
  const [selectionSnapshot, setSelectionSnapshot] = useState<string[]>([]);
  /** 每次发起预览自增，作为支付弹窗的 key 强制重置内部状态 */
  const [paySessionId, setPaySessionId] = useState(0);
  const [cancelPromptVisible, setCancelPromptVisible] = useState(false);
  const [surchargeDialog, setSurchargeDialog] = useState<SurchargeDialog | null>(null);
  const [surchargeDraft, setSurchargeDraft] = useState("10");
  const [surchargeError, setSurchargeError] = useState("");
  const [raisingPrice, setRaisingPrice] = useState(false);
  const surchargeBusyRef = useRef(false);
  const openSurchargeScopeRef = useRef<string | null>(null);
  const [surchargeSnapshot, setSurchargeSnapshot] = useState(0);
  /** 首位候选人出现的短暂庆祝动效 */
  const [celebrating, setCelebrating] = useState(false);
  /** 已经触发过庆祝，避免轮询追加候选人重复播 */
  const celebratedRef = useRef(false);
  /** 派单无人接单提示：弹窗显隐与本次派单所属俱乐部 */
  const [noGrabLobbyVisible, setNoGrabLobbyVisible] = useState(false);
  const [noGrabLobbyOptions, setNoGrabLobbyOptions] = useState<NoGrabLobbyRooms | null>(null);
  const noGrabChecking = useRef(false);
  const latestGrabSnapshot = useRef<{ requestNo: string; grabs: QuickMatchGrabItem[] } | null>(null);
  const endedDuringGuidedDeparture = useRef(false);
  const noGrabScope = useRef({ focused, requestNo, token, payVisible, cancelPromptVisible,
    surchargeVisible: false, submitting: false, orderPending: false, lobbyVisible: false });

  /** 按路由栈返回进入匹配前的页面；无可返回时回 tabs */
  const leaveMatchFlow = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }, []);

  const reminderKey = `${userId}:${requestNo}`;
  const handleEnded = useCallback(() => {
    surchargeReminders.delete(reminderKey);
    if (isNoGrabChannelDeparture(requestNo)) {
      endedDuringGuidedDeparture.current = true;
      return;
    }
    noGrabScope.current.focused = false;
    leaveMatchFlow();
  }, [leaveMatchFlow, reminderKey, requestNo]);

  const session = useQuickMatchSession(requestNo, {
    expireTime: expireTime || undefined,
    onEnded: handleEnded,
    onGrabListUpdated: (detail, grabs) => {
      latestGrabSnapshot.current = { requestNo: detail.requestNo, grabs };
      handleSurchargeReminder(detail, grabs);
      handleNoGrabLobbyReminder(detail, grabs);
      // 提示已展示期间若有人抢单，立即收起避免老板错过大神（对齐 PC 端展示期间复核）
      if (noGrabLobbyVisible && hasActiveGrab(grabs)) {
        setNoGrabLobbyVisible(false);
      }
    },
  });

  const isOwnDispatch = session.detail?.publishType === "BUYER"
    && session.detail?.buyerUserId === String(userId)
    && session.detail?.publishSource !== "ACTIVITY";
  const priorityDispatchEnabled = usePriorityDispatch(Boolean(focused && isOwnDispatch));

  const lobbyBlocked = surchargeDialog != null || raisingPrice || payVisible || cancelPromptVisible
    || session.submitting || session.orderPending;
  useEffect(() => {
    if (!token) {
      return;
    }
    const store = useNoGrabLobbyGlobalStore.getState();
    store.setDialogBlocked(requestNo, token, lobbyBlocked);
    return () => { store.setDialogBlocked(requestNo, token, false); };
  }, [requestNo, token, lobbyBlocked]);
  useEffect(() => {
    noGrabScope.current = { focused, requestNo, token, payVisible, cancelPromptVisible,
      surchargeVisible: surchargeDialog != null || raisingPrice, submitting: session.submitting,
      orderPending: session.orderPending, lobbyVisible: noGrabLobbyVisible };
    return () => { noGrabScope.current = { ...noGrabScope.current, focused: false }; };
  }, [focused, requestNo, token, payVisible, cancelPromptVisible, surchargeDialog, raisingPrice,
    session.submitting, session.orderPending, noGrabLobbyVisible]);

  // 注册到全局无人接单宿主：老板离开匹配页后由根布局宿主接管监测与弹窗，任意页面可提示
  useEffect(() => {
    if (!requestNo || !token) return;
    useNoGrabLobbyGlobalStore.getState().register(requestNo, token);
  }, [requestNo, token]);

  // 同步匹配页聚焦状态：聚焦时全局宿主暂停轮询，由页面本地逻辑负责（避免双弹窗）
  useFocusEffect(
    useCallback(() => {
      clearNoGrabChannelDeparture(requestNo);
      if (endedDuringGuidedDeparture.current) {
        endedDuringGuidedDeparture.current = false;
        leaveMatchFlow();
        return;
      }
      useNoGrabLobbyGlobalStore.getState().setMatchingFocused(true);
      return () => {
        useNoGrabLobbyGlobalStore.getState().setMatchingFocused(false);
      };
    }, [requestNo, leaveMatchFlow]),
  );

  const levelId = session.detail?.gameLevelId;
  const serviceId = session.detail?.gameServiceId;
  const servicesQuery = useQuery({
    queryKey: ["quick-match", "services", token, levelId],
    queryFn: ({ signal }) => fetchClubGameServices(levelId as string, token as string, signal),
    enabled: Boolean(token && levelId && serviceId),
  });
  const selectedService = servicesQuery.data?.find((service) => service.id === serviceId);

  const hasCandidates = session.candidates.length > 0;
  const canRaisePrice = canRaisePriceFor(session.detail);
  const currentSurcharge = session.detail?.surchargeAmount ?? 0;
  const estimatedPrice = session.detail?.publishType === "RECEPTION" && !isActivityQuickMatch(session.detail)
    ? matchSurchargeEstimate(session.detail, session.candidates.filter((grab) => session.selectedGrabIds.includes(grab.id)))
    : null;
  const reminderChecked = surchargeDialog?.reminderChecked ?? false;

  function canRaisePriceFor(detail: QuickMatchRequestDetail | null): boolean {
    return Boolean(token && detail?.requestNo === requestNo
      && !session.orderPending && canRaiseMatchPrice(detail, userId, Date.now()));
  }

  const closeSurcharge = useCallback(() => {
    openSurchargeScopeRef.current = null;
    setSurchargeDialog(null);
  }, []);

  useFocusEffect(useCallback(() => closeSurcharge, [closeSurcharge]));

  function openSurcharge(detail: QuickMatchRequestDetail | null, auto: boolean) {
    const scope = noGrabScope.current;
    if (auto && (detail?.publishType === "RECEPTION" || hasShownNoGrabLobby(String(userId || ""), requestNo) || scope.lobbyVisible
      || scope.payVisible || scope.cancelPromptVisible || scope.submitting || scope.orderPending)) {
      return;
    }
    if (!focused || payVisible || cancelPromptVisible || session.submitting || surchargeBusyRef.current
      || openSurchargeScopeRef.current === reminderKey || !canRaisePriceFor(detail)) {
      return;
    }
    const reminder = surchargeReminders.get(reminderKey);
    const idempotencyKey = Crypto.randomUUID();
    if (auto) {
      surchargeReminders.set(reminderKey, "shown");
    }
    openSurchargeScopeRef.current = reminderKey;
    setSurchargeDraft("10");
    setSurchargeError("");
    setSurchargeDialog({
      reminderKey,
      previousReminder: auto || reminder === "disabled" ? "shown" : reminder,
      reminderChecked: reminder === "disabled",
      idempotencyKey,
    });
  }

  async function handleSurchargeReminder(detail: QuickMatchRequestDetail, grabs: QuickMatchGrabItem[]): Promise<void> {
    const accountId = String(userId || "");
    await restoreNoGrabLobbyShown(accountId, detail.requestNo);
    const scope = noGrabScope.current;
    if (!scope.focused || scope.requestNo !== detail.requestNo || scope.token !== token
      || useAuthStore.getState().accessToken !== token || hasShownNoGrabLobby(accountId, detail.requestNo)) {
      return;
    }
    if (latestGrabSnapshot.current?.requestNo === detail.requestNo && hasActiveGrab(latestGrabSnapshot.current.grabs)) {
      return;
    }
    const reminder = surchargeReminders.get(reminderKey);
    if (reminder === "disabled" || reminder === "shown" || grabs.some((grab) => grab.grabStatus !== "FAILED")) {
      return;
    }
    const dueAt = reminder ?? parseServerDateTime(detail.createTime) + SURCHARGE_REMINDER_DELAY_MS;
    if (Date.now() >= dueAt) {
      openSurcharge(detail, true);
    }
  }

  /**
   * 普通及活动派单无人接单引导（对齐 PC 端 QuickMatchFloatingHost 语义）：
   * 发布超过配置延时（默认 30 秒）仍无人抢单时，弹频道大厅选择引导老板咨询接待客服。
   * 计时基准为 max(createTime, 首次进页观察时刻)：延迟进入匹配页时从进页重新起算，
   * 避免老板一进页就弹出已超时提示。同一需求只提示一次（模块级记忆，退出重进不重复）。
   */
  async function handleNoGrabLobbyReminder(detail: QuickMatchRequestDetail, grabs: QuickMatchGrabItem[]): Promise<void> {
    if (!focused || noGrabChecking.current) {
      return;
    }
    const accountId = String(userId || "");
    if (!isOwnBuyerNoGrabRequest(detail, accountId) || !isQuickMatchActive(detail)
      || isNoGrabLobbyHandled(detail.requestNo, accountId) || hasActiveGrab(grabs)) {
      return;
    }
    noGrabChecking.current = true;
    try {
      await restoreNoGrabLobbyShown(accountId, detail.requestNo);
      const delayMs = await fetchNoGrabReminderDelay();
      // 即使加价框尚未关闭也记录观察时间，关闭后不重新等待引导延时。
      if (!shouldShowNoGrabLobby(detail, grabs, delayMs, Date.now(), accountId) || !canShowLobby()) {
        return;
      }
      const options = detail.clubId ? await loadNoGrabLobbyRooms(String(detail.clubId)) : null;
      if (!canShowLobby()) {
        return;
      }
      if (!options?.rooms.length) {
        markNoGrabLobbyHandled(detail.requestNo, accountId);
        return;
      }
      const [latest, latestGrabs] = await Promise.all([
        fetchQuickMatchDetail(detail.requestNo, token as string),
        fetchQuickMatchGrabList(detail.requestNo, token as string),
      ]);
      if (!canShowLobby() || !isOwnBuyerNoGrabRequest(latest, accountId)
        || !isQuickMatchActive(latest) || hasActiveGrab(latestGrabs)) {
        return;
      }
      markNoGrabLobbyShown(accountId, detail.requestNo);
      noGrabScope.current.lobbyVisible = true;
      setNoGrabLobbyOptions(options);
      setNoGrabLobbyVisible(true);
    } catch {
      // 查询失败保留监测，下一轮重试；空列表才结束本次引导。
    } finally {
      noGrabChecking.current = false;
    }

    function canShowLobby(): boolean {
      const scope = noGrabScope.current;
      return Boolean(accountId && scope.focused && scope.requestNo === detail.requestNo && scope.token === token
        && !scope.payVisible && !scope.cancelPromptVisible && !scope.surchargeVisible
        && !scope.submitting && !scope.orderPending && openSurchargeScopeRef.current == null
        && !(latestGrabSnapshot.current?.requestNo === detail.requestNo && hasActiveGrab(latestGrabSnapshot.current.grabs))
        && useAuthStore.getState().accessToken === token
        && !isNoGrabLobbyHandled(detail.requestNo, accountId));
    }
  }

  const resumeLobbyCheck = useRef(handleNoGrabLobbyReminder);
  useEffect(() => { resumeLobbyCheck.current = handleNoGrabLobbyReminder; });
  const previousLobbyBlocked = useRef(false);
  useEffect(() => {
    const wasBlocked = previousLobbyBlocked.current;
    previousLobbyBlocked.current = lobbyBlocked;
    if (!wasBlocked || lobbyBlocked || !focused || !token) {
      return;
    }
    let cancelled = false;
    // 加价、支付或取消确认关闭后按最新数据复核，不依赖旧的抢单列表。
    Promise.all([fetchQuickMatchDetail(requestNo, token), fetchQuickMatchGrabList(requestNo, token)])
      .then(([detail, grabs]) => {
        if (!cancelled) {
          return resumeLobbyCheck.current(detail, grabs);
        }
      }).catch(() => {
        // 查询失败交给已有匹配轮询重试。
      });
    return () => { cancelled = true; };
  }, [lobbyBlocked, focused, requestNo, token]);

  function openManualSurcharge() {
    openSurcharge(session.detail, false);
  }

  function toggleSurchargeReminder() {
    if (!surchargeDialog || surchargeBusyRef.current) {
      return;
    }
    const checked = !surchargeDialog.reminderChecked;
    const reminder = checked ? "disabled" : surchargeDialog.previousReminder;
    if (reminder === undefined) {
      surchargeReminders.delete(reminderKey);
    } else {
      surchargeReminders.set(reminderKey, reminder);
    }
    setSurchargeDialog({ ...surchargeDialog, reminderChecked: checked });
  }

  async function confirmSurcharge() {
    if (!token || !surchargeDialog || !canRaisePrice || surchargeBusyRef.current) {
      return;
    }
    if (!isValidSurcharge(surchargeDraft)) {
      setSurchargeError("加价金额须为10～100万钻石，最多两位小数");
      return;
    }
    surchargeBusyRef.current = true;
    const amount = surchargeDialog.submittedAmount ?? Number(surchargeDraft);
    setSurchargeDialog({ ...surchargeDialog, submittedAmount: amount });
    setSurchargeError("");
    setRaisingPrice(true);
    try {
      const detail = await raiseQuickMatchPrice(requestNo, amount, surchargeDialog.idempotencyKey, token);
      if (useAuthStore.getState().accessToken !== token) {
        return;
      }
      session.updateDetail(detail);
      if (surchargeReminders.get(reminderKey) !== "disabled") {
        surchargeReminders.set(reminderKey, Date.now() + SURCHARGE_REMINDER_DELAY_MS);
      }
      closeSurcharge();
      showToast("加价成功");
    } catch (error) {
      setSurchargeError(error instanceof Error ? error.message : "加价失败，请重试");
    } finally {
      surchargeBusyRef.current = false;
      setRaisingPrice(false);
    }
  }

  // 首位陪玩出现时短暂播一段庆祝动效（一次性）
  useEffect(() => {
    if (!hasCandidates || celebratedRef.current) return;
    celebratedRef.current = true;
    setCelebrating(true);
    const timer = setTimeout(() => setCelebrating(false), 900);
    return () => clearTimeout(timer);
  }, [hasCandidates]);
  
  // 有人抢单或派单结束隐藏提示：抢单由 onGrabListUpdated 回调收起，此处派生值兜底渲染层隐藏
  const lobbyHasActiveGrab = hasActiveGrab(session.candidates);
  const lobbyActive = isOwnBuyerNoGrabRequest(session.detail, String(userId || "")) && isQuickMatchActive(session.detail);
  
  /** 先发送卡片，成功后才收起引导并复用既有切房流程。 */
  const handleNoGrabConfirm = useCallback(async (room: ChannelRoom, channelId?: string) => {
    if (!noGrabLobbyOptions || !channelId) {
      throw new Error("频道信息不完整，请重新打开引导");
    }
    try {
      await enterNoGrabChannel(requestNo, noGrabLobbyOptions.clubId, room, channelId,
        () => setNoGrabLobbyVisible(false), () => {
          const scope = noGrabScope.current;
          return scope.focused && scope.requestNo === requestNo && scope.token === token;
        });
    } catch (error) {
      if (endedDuringGuidedDeparture.current) {
        endedDuringGuidedDeparture.current = false;
        showToast(error instanceof Error ? error.message : "派单卡片发送失败，请重试");
        leaveMatchFlow();
      }
      throw error;
    }
  }, [noGrabLobbyOptions, requestNo, token, leaveMatchFlow]);

  const openCancelPrompt = useCallback(() => {
    setCancelPromptVisible(true);
  }, []);

  const handleSelectAndOrder = useCallback(async () => {
    if (!token) {
      return;
    }
    if (session.submitting || surchargeBusyRef.current || surchargeDialog) {
      return;
    }
    if (!session.selectedGrabIds.length) {
      showToast("请先选择陪玩");
      return;
    }
    const detail = session.detailRef.current;
    const grabIds = [...session.selectedGrabIds];
    const surchargeAtPreview = detail?.surchargeAmount ?? 0;
    const preferCard = Boolean(
      userId != null && detail && (!detail.buyerUserId || detail.buyerUserId === String(userId)) &&
        !isActivityQuickMatch(detail) && detail.publishSource !== "ACTIVITY",
    );
    session.setSubmitting(true);
    try {
      // 代客下单：接待派单的派单人代老板建单，直接建单不拉支付预览（派单人非买家，不走盼享卡优选）
      if (detail?.publishType === "RECEPTION" && detail.dispatcherUserId === String(userId) && detail.buyerUserId !== String(userId)) {
        session.setOrderPending(true);
        try {
          await selectAndCreateOrder(requestNo, grabIds, token, surchargeAtPreview);
        } catch (error) {
          session.setOrderPending(false);
          throw error;
        }
        if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(userId)) {
          return;
        }
        showToast("订单已创建，等待老板支付");
        leaveMatchFlow();
        return;
      }
      let preview: QuickMatchPaymentPreview;
      try {
        preview = preferCard
          ? await fetchQuickMatchPaymentPreview(requestNo, grabIds, token, { paymentMethodCode: "PANXIANG_CARD" })
          : await fetchQuickMatchPaymentPreview(requestNo, grabIds, token);
      } catch (error) {
        if (!preferCard || !(error instanceof Error) || !error.message.includes("支付方式暂不支持")) {
          throw error;
        }
        preview = await fetchQuickMatchPaymentPreview(requestNo, grabIds, token);
      }
      const bestCard = preferCard ? preview.paymentMethods.filter((method) =>
        method.code === "PANXIANG_CARD" && method.userCardId != null && method.balance >= method.payableAmount,
      ).sort((a, b) => b.discountAmount - a.discountAmount || b.balance - a.balance)[0] : undefined;
      if (bestCard && !bestCard.selected) {
        preview = await fetchQuickMatchPaymentPreview(requestNo, grabIds, token, {
          paymentMethodCode: "PANXIANG_CARD",
          userCardId: bestCard.userCardId,
        });
      }
      if (!preferCard) {
        preview = { ...preview, paymentMethods: preview.paymentMethods.filter((method) => method.code === "DIAMOND") };
      }
      if (!preview.paymentMethods.length || useAuthStore.getState().accessToken !== token) {
        throw new Error("支付明细预览获取失败");
      }
      if ((session.detailRef.current?.surchargeAmount ?? 0) !== surchargeAtPreview) {
        showToast("加价金额已变化，请重新确认下单");
        return;
      }
      setSurchargeSnapshot(surchargeAtPreview);
      setSelectionSnapshot(grabIds);
      setPayPreview(preview);
      setPaySessionId((id) => id + 1);
      session.setSelectionLocked(true);
      setPayVisible(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "支付明细预览获取失败");
    } finally {
      session.setSubmitting(false);
    }
  }, [requestNo, session, surchargeDialog, token, userId, leaveMatchFlow]);

  /** 支付弹窗关闭：未建单回匹配继续选人；已建单提示去订单中心补付 */
  const handlePaySheetClose = useCallback(
    (phase: "previewing" | "ordersCreated") => {
      setPayVisible(false);
      setPayPreview(null);
      session.setSelectionLocked(false);
      if (phase === "ordersCreated") {
        showToast("订单已创建，请在5分钟内到订单中心支付");
        leaveMatchFlow();
      }
    },
    [leaveMatchFlow, session],
  );

  // TODO(临时注释): 支付成功关闭试音房
  // const closeAuditionRoom = session.closeAuditionRoom;
  const handlePaid = useCallback(
    (orders: QuickMatchCreatedOrder[]) => {
      setPayVisible(false);
      setPayPreview(null);
      session.setSelectionLocked(false);
      showToast("支付成功");
      const companionUserIds: string[] = [];
      for (const order of orders) {
        const uid = order.serviceUserId;
        if (!uid || uid === "0" || companionUserIds.includes(uid)) {
          continue;
        }
        companionUserIds.push(uid);
      }
      if (token && session.detail?.publishType === "RECEPTION") {
        afterProxyMatchPaidInviteChannel({ companionUserIds, token, returnToOrders: true });
        return;
      }
      if (token && session.detail?.needVoice === false) {
        afterQuickMatchPaidOpenRoom({
          companionUserIds,
          token,
          clubId: session.detail.clubId,
          returnToOrders: true,
        });
        return;
      }
      const firstCompanionId = companionUserIds[0];
      if (!firstCompanionId) {
        leaveMatchFlow();
        return;
      }
      const firstCandidate = session.candidates.find(
        (item) => item.companionUserId === firstCompanionId,
      );
      // replace：用聊天页替换匹配页；多陪玩时仅打开首位会话，其余只发消息
      void afterOrderPaidOpenChat({
        companionUserIds,
        token,
        navigate: "replace",
        chat: {
          id: firstCompanionId,
          title: firstCandidate?.nickname || "用户聊天",
          avatar: firstCandidate?.headImage,
          clubId: session.detail?.clubId
            ? String(session.detail.clubId)
            : undefined,
        },
      });
    },
    [leaveMatchFlow, session, token],
  );

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Stack.Screen options={{ headerShown: false }} />
      <Image
        source={bgPublishDark}
        style={styles.background}
        contentFit="fill"
        pointerEvents="none"
      />

      <View style={[styles.nav, { paddingTop: insets.top }]}>
        <View style={styles.navBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={12}
            onPress={leaveMatchFlow}
            style={styles.backButton}
          >
            <ChevronLeft24Regular
              color="white"
              width={24}
              height={24}
              style={styles.backIcon}
            />
          </Pressable>
          <Animated.Text
            key={hasCandidates ? "grab" : "waiting"}
            entering={FadeIn.duration(220)}
            style={styles.navTitle}
          >
            {hasCandidates ? "选择陪玩" : "一键匹配"}
          </Animated.Text>
          {hasCandidates ? (
            <View style={styles.navRight}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="取消"
                hitSlop={12}
                onPress={openCancelPrompt}
              >
                <Text style={styles.navCancel}>取消</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.navRight} />
          )}
        </View>
      </View>

      {canRaisePrice && !payVisible ? (
        <View style={styles.surchargeBar}>
          <Text style={styles.surchargeText}>{currentSurcharge > 0 ? `已加价 ${currentSurcharge} 钻石/人` : "高峰期可尝试加价派单"}</Text>
          <Pressable accessibilityRole="button" disabled={session.submitting || raisingPrice} onPress={openManualSurcharge} style={styles.surchargeButton}>
            <Text style={styles.surchargeButtonText}>{currentSurcharge > 0 ? "继续加价" : "加价"}</Text>
          </Pressable>
        </View>
      ) : null}
      {estimatedPrice !== null ? (
        <Text style={styles.surchargeEstimate}>价格预估 {estimatedPrice} 钻石</Text>
      ) : null}
      <View style={styles.body}>
        {hasCandidates ? (
          <MatchingGrabListView
            priorityDispatchEnabled={priorityDispatchEnabled}
            countdownText={session.countdownText}
            countdownSec={session.countdownSec}
            candidates={session.candidates}
            newCandidateIds={session.newCandidateIds}
            selectedGrabIds={session.selectedGrabIds}
            submitting={session.submitting}
            multiCompanion={isMultiCompanionRequest(session.detail, selectedService)}
            onSelect={session.toggleGrab}
            onConfirm={() => void handleSelectAndOrder()}
          />
        ) : (
          <MatchingWaitingView
            countdownText={session.countdownText}
            countdownSec={session.countdownSec}
            game={game}
            priorityDispatchEnabled={Boolean(priorityDispatchEnabled)}
            onCancel={openCancelPrompt}
          />
        )}
      </View>

      {celebrating ? (
        <MatchCelebrationOverlay
          centeredOn={{ x: width / 2, y: (insets.top + 44 + height) * 0.45 }}
        />
      ) : null}

      <MatchPaySheet
        key={paySessionId}
        visible={payVisible}
        requestNo={requestNo}
        token={token}
        preview={payPreview}
        selectionSnapshot={selectionSnapshot}
        surchargeSnapshot={surchargeSnapshot}
        selectionMatchesSnapshot={() =>
          surchargeSnapshot === (session.detail?.surchargeAmount ?? 0) &&
          selectionSnapshot.length === session.selectedGrabIds.length &&
          selectionSnapshot.every((id) => session.selectedGrabIds.includes(id))
        }
        onClose={handlePaySheetClose}
        onOrdersCreated={() => session.setOrderPending(true)}
        onPaid={handlePaid}
      />

      <Modal
        transparent
        visible={surchargeDialog?.reminderKey === reminderKey && focused && canRaisePrice && !payVisible && !cancelPromptVisible}
        animationType="fade"
        onRequestClose={() => {
          if (!raisingPrice) {
            closeSurcharge();
          }
        }}
      >
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.modalBackdrop}>
          <View style={styles.surchargeDialog}>
            <Text style={styles.dialogTitle}>订单加价</Text>
            <Text style={styles.dialogHint}>高峰期陪玩师可能比较忙，您可以尝试加价派单</Text>
            <TextInput
              accessibilityLabel="加价金额"
              keyboardType="decimal-pad"
              editable={!raisingPrice && surchargeDialog?.submittedAmount == null}
              value={surchargeDraft}
              onChangeText={(value) => {
                setSurchargeDraft(filterSurchargeInput(value));
                setSurchargeError("");
              }}
              placeholder="输入10～1000000钻石数量"
              cursorColor="#FE1F4C"
              style={styles.surchargeInput}
            />
            <Text style={styles.dialogHint}>加价金额按每位陪玩分别计算，最多两位小数</Text>
            {surchargeError ? <Text accessibilityRole="alert" style={styles.surchargeError}>{surchargeError}</Text> : null}
            {session.detail?.publishType !== "RECEPTION" ? <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: reminderChecked, disabled: raisingPrice }}
              disabled={raisingPrice}
              onPress={toggleSurchargeReminder}
              style={styles.reminderRow}
            >
              <View style={[styles.reminderCheckbox, reminderChecked && styles.reminderCheckboxChecked]}>
                {reminderChecked ? <Checkmark16Regular color="#FFFFFF" width={14} height={14} /> : null}
              </View>
              <Text style={styles.reminderLabel}>不再提示</Text>
            </Pressable> : null}
            <View style={styles.dialogActions}>
              <Pressable disabled={raisingPrice} onPress={closeSurcharge} style={styles.dialogAction}><Text>取消</Text></Pressable>
              <Pressable disabled={raisingPrice} onPress={confirmSurcharge} style={[styles.dialogAction, styles.dialogConfirm]}><Text style={styles.surchargeButtonText}>{raisingPrice ? "加价中..." : "确认加价"}</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <AppPrompt
        visible={cancelPromptVisible}
        title="提示"
        message="确定取消当前派单吗？"
        confirmText="取消派单"
        cancelText="继续等待"
        onCancel={() => setCancelPromptVisible(false)}
        onConfirm={() => {
          setCancelPromptVisible(false);
          void session.cancelMatching();
        }}
      />

      <NoGrabLobbyDialog
        visible={noGrabLobbyVisible && lobbyActive && !lobbyHasActiveGrab && focused && !lobbyBlocked}
        options={noGrabLobbyOptions}
        onClose={() => setNoGrabLobbyVisible(false)}
        onConfirm={handleNoGrabConfirm}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0C0C2E",
  },
  background: {
    ...StyleSheet.absoluteFill,
  },
  nav: {
    width: "100%",
  },
  navBar: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    width: 56,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  backIcon: {
    width: 24,
    height: 24,
  },
  navTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
  },
  navRight: {
    minWidth: 56,
    height: 44,
    paddingRight: 16,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  navCancel: {
    fontSize: 14,
    lineHeight: 22,
    color: "#FFFFFF",
  },
  body: {
    flex: 1,
  },
  surchargeBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, padding: 10 },
  surchargeText: { color: "#FFFFFF", fontSize: 12 },
  surchargeEstimate: { color: "#FFFFFF", fontSize: 12, textAlign: "center", marginBottom: 8 },
  surchargeButton: { backgroundColor: "#FE4267", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  surchargeButtonText: { color: "#FFFFFF", fontSize: 14 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", paddingHorizontal: 28 },
  surchargeDialog: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 20, gap: 12 },
  dialogTitle: { color: "#111111", fontSize: 18, fontWeight: "600" },
  dialogHint: { color: "#888888", fontSize: 12, lineHeight: 18 },
  surchargeError: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
  surchargeInput: { backgroundColor: "#F5F6F7", borderRadius: 8, paddingHorizontal: 12, height: 44, color: "#111111" },
  reminderRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  reminderCheckbox: { width: 18, height: 18, borderWidth: 1, borderColor: "#72727A", borderRadius: 4, alignItems: "center", justifyContent: "center" },
  reminderCheckboxChecked: { backgroundColor: "#D9164B", borderColor: "#D9164B" },
  reminderLabel: { color: "#52525B", fontSize: 13, lineHeight: 18 },
  dialogActions: { flexDirection: "row", gap: 12 },
  dialogAction: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 8, height: 42, backgroundColor: "#F5F6F7" },
  dialogConfirm: { backgroundColor: "#FE4267" },
});
