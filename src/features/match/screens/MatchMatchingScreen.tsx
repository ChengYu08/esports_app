import { useAuthStore } from "@esports/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import * as Crypto from "expo-crypto";
import { Stack, router } from "expo-router";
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

import { fetchClubGameServices, fetchQuickMatchPaymentPreview, raiseQuickMatchPrice } from "@/features/match/api/match.api";
import {
  isMultiCompanionRequest,
  type MatchGame,
  type QuickMatchCreatedOrder,
  type QuickMatchPaymentPreview,
} from "@/features/match/api/match.types";
import { MatchCelebrationOverlay } from "@/features/match/components/MatchCelebrationOverlay";
import { MatchPaySheet } from "@/features/match/components/MatchPaySheet";
import { MatchingGrabListView } from "@/features/match/components/MatchingGrabListView";
import { MatchingWaitingView } from "@/features/match/components/MatchingWaitingView";
import { useQuickMatchSession } from "@/features/match/hooks/use-quick-match-session";
import { filterSurchargeInput, isValidSurcharge } from "@/features/order/surcharge";
import { afterOrderPaidOpenChat, afterQuickMatchPaidOpenRoom } from "@/features/order/notify-order-paid";
import { parseServerDateTime } from "@/shared/time/server-date";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";

const reminderTimes = new Map<string, number>();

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
  const [surchargeVisible, setSurchargeVisible] = useState(false);
  const [surchargeDraft, setSurchargeDraft] = useState("10");
  const [surchargeError, setSurchargeError] = useState("");
  const [reminderPreference, setReminderPreference] = useState<{ userId: string; disabled: boolean } | null>(null);
  const [raisingPrice, setRaisingPrice] = useState(false);
  const surchargeBusyRef = useRef(false);
  const surchargeKey = useRef("");
  const [surchargeSnapshot, setSurchargeSnapshot] = useState(0);
  /** 首位候选人出现的短暂庆祝动效 */
  const [celebrating, setCelebrating] = useState(false);
  /** 已经触发过庆祝，避免轮询追加候选人重复播 */
  const celebratedRef = useRef(false);

  /** 按路由栈返回进入匹配前的页面；无可返回时回 tabs */
  const leaveMatchFlow = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }, []);

  const handleEnded = useCallback(() => {
    leaveMatchFlow();
  }, [leaveMatchFlow]);

  const session = useQuickMatchSession(requestNo, {
    expireTime: expireTime || undefined,
    onEnded: handleEnded,
  });

  const levelId = session.detail?.gameLevelId;
  const serviceId = session.detail?.gameServiceId;
  const servicesQuery = useQuery({
    queryKey: ["quick-match", "services", token, levelId],
    queryFn: ({ signal }) => fetchClubGameServices(levelId as string, token as string, signal),
    enabled: Boolean(token && levelId && serviceId),
  });
  const selectedService = servicesQuery.data?.find((service) => service.id === serviceId);

  const hasCandidates = session.candidates.length > 0;
  const canRaisePrice = Boolean(token && userId && session.detail?.buyerUserId === String(userId)
    && session.detail?.status === "MATCHING" && session.detail.publishSource !== "ACTIVITY"
    && !session.detail.activityCode && !session.orderPending);
  const currentSurcharge = session.detail?.surchargeAmount ?? 0;

  useEffect(() => {
    if (!userId) {
      return;
    }
    let active = true;
    const id = String(userId);
    AsyncStorage.getItem(`quick-match-surcharge-reminder-disabled:${id}`).then((value) => {
      if (active) {
        setReminderPreference({ userId: id, disabled: value === "1" });
      }
    }).catch(() => {
      if (active) {
        setReminderPreference({ userId: id, disabled: false });
      }
    });
    return () => { active = false; };
  }, [userId]);

  const closeSurcharge = useCallback(() => {
    reminderTimes.set(`${userId}:${requestNo}`, Date.now());
    setSurchargeVisible(false);
  }, [requestNo, userId]);

  const disableSurchargeReminder = async () => {
    if (!userId) {
      return;
    }
    try {
      await AsyncStorage.setItem(`quick-match-surcharge-reminder-disabled:${userId}`, "1");
      setReminderPreference({ userId: String(userId), disabled: true });
      setSurchargeVisible(false);
    } catch {
      showToast("保存提醒设置失败，请重试");
    }
  };

  const openSurcharge = useCallback(() => {
    surchargeKey.current = Crypto.randomUUID();
    setSurchargeDraft("10");
    setSurchargeError("");
    setSurchargeVisible(true);
  }, []);

  useEffect(() => {
    if (!canRaisePrice || reminderPreference?.userId !== String(userId) || reminderPreference.disabled || hasCandidates || payVisible || surchargeVisible || session.submitting) {
      return;
    }
    const created = parseServerDateTime(session.detail?.createTime);
    if (!Number.isFinite(created)) {
      return;
    }
    const lastTime = reminderTimes.get(`${userId}:${requestNo}`) ?? created;
    const timer = setTimeout(openSurcharge, Math.max(0, lastTime + 15000 - Date.now()));
    return () => clearTimeout(timer);
  }, [canRaisePrice, hasCandidates, openSurcharge, payVisible, reminderPreference, requestNo, session.detail?.createTime, session.submitting, surchargeVisible, userId]);

  async function confirmSurcharge() {
    if (!token || !canRaisePrice || surchargeBusyRef.current) {
      return;
    }
    if (!isValidSurcharge(surchargeDraft)) {
      setSurchargeError("加价金额须为10～100万钻石，最多两位小数");
      return;
    }
    surchargeBusyRef.current = true;
    setSurchargeError("");
    setRaisingPrice(true);
    try {
      const detail = await raiseQuickMatchPrice(requestNo, Number(surchargeDraft), surchargeKey.current, token);
      session.updateDetail(detail);
      closeSurcharge();
      showToast("加价成功");
    } catch (error) {
      setSurchargeError(error instanceof Error ? error.message : "加价失败，请重试");
    } finally {
      surchargeBusyRef.current = false;
      setRaisingPrice(false);
    }
  }

  // 首个陪玩出现时短暂播一段庆祝动效（一次性）
  useEffect(() => {
    if (!hasCandidates || celebratedRef.current) return;
    celebratedRef.current = true;
    setCelebrating(true);
    const timer = setTimeout(() => setCelebrating(false), 900);
    return () => clearTimeout(timer);
  }, [hasCandidates]);

  const openCancelPrompt = useCallback(() => {
    setCancelPromptVisible(true);
  }, []);

  const handleSelectAndOrder = useCallback(async () => {
    if (!token) {
      return;
    }
    if (session.submitting) {
      return;
    }
    if (!session.selectedGrabIds.length) {
      showToast("请先选择陪玩");
      return;
    }
    const surchargeAtPreview = session.detailRef.current?.surchargeAmount ?? 0;
    session.setSubmitting(true);
    try {
      const preview = await fetchQuickMatchPaymentPreview(
        requestNo,
        [...session.selectedGrabIds],
        token,
      );
      if ((session.detailRef.current?.surchargeAmount ?? 0) !== surchargeAtPreview) {
        showToast("加价金额已变化，请重新确认下单");
        return;
      }
      setSurchargeSnapshot(surchargeAtPreview);
      setSelectionSnapshot([...session.selectedGrabIds]);
      setPayPreview(preview);
      setPaySessionId((id) => id + 1);
      session.setSelectionLocked(true);
      setPayVisible(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "支付明细预览获取失败");
    } finally {
      session.setSubmitting(false);
    }
  }, [requestNo, session, token]);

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
          <Pressable accessibilityRole="button" disabled={session.submitting || raisingPrice} onPress={openSurcharge} style={styles.surchargeButton}>
            <Text style={styles.surchargeButtonText}>{currentSurcharge > 0 ? "继续加价" : "加价"}</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.body}>
        {hasCandidates ? (
          <MatchingGrabListView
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

      <Modal transparent visible={surchargeVisible && canRaisePrice && !payVisible} animationType="fade" onRequestClose={() => { if (!raisingPrice) { closeSurcharge(); } }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.modalBackdrop}>
          <View style={styles.surchargeDialog}>
            <Text style={styles.dialogTitle}>订单加价</Text>
            <Text style={styles.dialogHint}>高峰期陪玩师可能比较忙，您可以尝试加价派单</Text>
            <TextInput
              accessibilityLabel="加价金额"
              keyboardType="decimal-pad"
              editable={!raisingPrice}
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
            <Pressable accessibilityRole="button" disabled={raisingPrice} onPress={disableSurchargeReminder}>
              <Text style={styles.dialogHint}>不再提示</Text>
            </Pressable>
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
  surchargeButton: { backgroundColor: "#FE4267", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  surchargeButtonText: { color: "#FFFFFF", fontSize: 14 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", paddingHorizontal: 28 },
  surchargeDialog: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 20, gap: 12 },
  dialogTitle: { color: "#111111", fontSize: 18, fontWeight: "600" },
  dialogHint: { color: "#888888", fontSize: 12, lineHeight: 18 },
  surchargeError: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
  surchargeInput: { backgroundColor: "#F5F6F7", borderRadius: 8, paddingHorizontal: 12, height: 44, color: "#111111" },
  dialogActions: { flexDirection: "row", gap: 12 },
  dialogAction: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 8, height: 42, backgroundColor: "#F5F6F7" },
  dialogConfirm: { backgroundColor: "#FE4267" },
});
