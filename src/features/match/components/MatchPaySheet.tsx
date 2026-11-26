import { Dismiss16Regular } from "@fluentui/react-native-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@esports/auth";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type {
  QuickMatchCreatedOrder,
  QuickMatchPaymentMethodItem,
  QuickMatchPaymentPreview,
} from "@/features/match/api/match.types";
import { MatchLinearGradient } from "@/features/match/components/MatchLinearGradient";
import {
  confirmQuickMatchPay,
  type ConfirmPayState,
} from "@/features/match/quick-match-confirm-pay";
import { fetchQuickMatchPaymentPreview } from "@/features/match/api/match.api";
import { CardPaymentOptions } from "@/features/panxiang-card/CardPaymentOptions";
import { CARD_QUERY_KEY } from "@/features/panxiang-card/panxiang-card.api";
import { showToast } from "@/shared/ui/app-toast";
import { useStarBalance } from "@/features/mine/hooks/use-star-balance";
import { getDDinProStyle } from "@/shared/theme/typography";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { BottomSheet } from "@/shared/ui/BottomSheet";

const CONFIRM_GRADIENT = ["#FF1F2E", "#FF1F69"] as const;
type MatchPaySheetProps = {
  visible: boolean;
  requestNo: string | null;
  token: string | null;
  /** 建单前支付明细预览（点"确定选择"时获取） */
  preview: QuickMatchPaymentPreview | null;
  /** 预览时的选择快照，建单按快照执行 */
  selectionSnapshot: string[];
  surchargeSnapshot: number;
  /** 当前选择是否仍与快照一致（防御校验） */
  selectionMatchesSnapshot: () => boolean;
  /** 关闭弹窗；ordersCreated 表示已建单未支付 */
  onClose: (phase: "previewing" | "ordersCreated") => void;
  /** 建单成功：父级置 orderPending 防止超时/结束信令清会话 */
  onOrdersCreated: () => void;
  onPaid: (orders: QuickMatchCreatedOrder[]) => void;
};

function selectedPayment(preview: QuickMatchPaymentPreview | null) {
  const methods = preview?.paymentMethods.filter((item) =>
    item.code === "DIAMOND" || (item.code === "PANXIANG_CARD" && item.userCardId != null),
  );
  return methods?.find((item) => item.selected) ?? methods?.[0];
}

function methodKey(method: QuickMatchPaymentMethodItem | undefined) {
  return method?.code === "PANXIANG_CARD" && method.userCardId != null ? String(method.userCardId) : "DIAMOND";
}

export function MatchPaySheet({
  visible,
  requestNo,
  token,
  preview,
  selectionSnapshot,
  surchargeSnapshot,
  selectionMatchesSnapshot,
  onClose,
  onOrdersCreated,
  onPaid,
}: MatchPaySheetProps) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [updatedPreview, setUpdatedPreview] = useState<QuickMatchPaymentPreview | null>(null);
  const currentPreview = updatedPreview ?? preview;
  const method = selectedPayment(currentPreview);
  const [state, setState] = useState<ConfirmPayState>(() => ({
    ordersCreated: false,
    expectedTotal:
      selectedPayment(preview)?.payableAmount ?? preview?.totalPrice ?? 0,
    orders: [],
  }));
  const [paying, setPaying] = useState(false);
  const [switching, setSwitching] = useState(false);
  const busy = useRef(false);
  const [recharging, setRecharging] = useState(false);
  const [prompt, setPrompt] = useState<{
    title?: string;
    message: string;
  } | null>(null);

  // 初始余额取预览快照；充值返回后由 useStarBalance 在页面 focus 时刷新
  const cardId = method?.code === "PANXIANG_CARD" ? method.userCardId : undefined;
  const cardPayment = cardId != null;
  useFocusEffect(useCallback(() => {
    setRecharging(false);
  }, []));

  const starBalance = useStarBalance(token, visible && !recharging && Boolean(preview) && !cardPayment, {
    initialBalance: preview?.paymentMethods.find((item) => item.code === "DIAMOND")?.balance ?? null,
  });
  const balance = cardPayment ? method?.balance ?? null : starBalance;
  const payDisabled = paying || switching || balance === null || !method;
  const cardOptions = (currentPreview?.paymentMethods ?? []).flatMap((item) => {
    if (item.code !== "PANXIANG_CARD" || item.userCardId == null || item.balance < item.payableAmount) {
      return [];
    }
    return [{
      userCardId: item.userCardId,
      cardName: item.cardName ?? item.name,
      bgUrl: item.bgUrl,
      textColor: item.textColor,
      discountText: item.discountText,
      balance: item.balance,
      payableAmount: item.payableAmount,
    }];
  });

  async function selectPayment(key: string) {
    if (!token || !requestNo || busy.current || state.ordersCreated || key === methodKey(method)) {
      return;
    }
    const selectedCard = cardOptions.find((item) => String(item.userCardId) === key);
    busy.current = true;
    setSwitching(true);
    try {
      const next = await fetchQuickMatchPaymentPreview(requestNo, selectionSnapshot, token, selectedCard
        ? { paymentMethodCode: "PANXIANG_CARD", userCardId: selectedCard.userCardId }
        : { paymentMethodCode: "DIAMOND" });
      if (useAuthStore.getState().accessToken !== token || !selectionMatchesSnapshot()) {
        return;
      }
      const nextMethod = selectedPayment(next);
      if (nextMethod && methodKey(nextMethod) === key) {
        setUpdatedPreview(next);
        setState((current) => ({ ...current, expectedTotal: nextMethod.payableAmount }));
      } else {
        showToast("该支付方式当前不可用");
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "切换支付方式失败");
    } finally {
      busy.current = false;
      setSwitching(false);
    }
  }

  async function confirmPay() {
    if (busy.current || payDisabled || !currentPreview || !token || !requestNo || useAuthStore.getState().accessToken !== token) {
      return;
    }
    busy.current = true;
    setPaying(true);
    try {
      const next = await confirmQuickMatchPay(state, {
        requestNo,
        token,
        grabIds: selectionSnapshot,
        surchargeAmount: surchargeSnapshot,
        userCardId: cardId,
        balance: balance ?? 0,
        selectionMatchesSnapshot,
        onSelectionChanged: () => onClose("previewing"),
        onOrdersCreated,
        onBalanceInsufficient: () => {
          setPrompt({
            title: cardPayment ? "卡内余额不足" : "余额不足",
            message: cardPayment ? "请续充盼享卡后再支付" : "当前钻石余额不足，请充值后再支付",
          });
        },
        onPaid: (orders) => {
          if (cardPayment) {
            queryClient.invalidateQueries({ queryKey: CARD_QUERY_KEY });
          }
          onPaid(orders);
        },
      });
      setState(next);
    } finally {
      busy.current = false;
      setPaying(false);
    }
  }

  const discountAmount = method?.discountAmount ?? 0;
  const showDiscounted = discountAmount > 0;
  const originalTotal = currentPreview?.totalPrice ?? 0;
  const totalValue = state.expectedTotal;

  return (
    <>
      <BottomSheet
        visible={visible && !recharging}
        onClose={() => {
          if (!busy.current) {
            onClose(state.ordersCreated ? "ordersCreated" : "previewing");
          }
        }}
        dismissOnBackdropPress={!paying && !switching}
        contentStyle={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom, 12) + 12 },
        ]}
        overlay={
          <AppPrompt
            inline
            visible={Boolean(prompt)}
            title={prompt?.title}
            message={prompt?.message ?? ""}
            confirmText={prompt?.title === "余额不足" ? "去充值" : "知道了"}
            cancelText={prompt?.title === "余额不足" ? "取消" : undefined}
            onCancel={
              prompt?.title === "余额不足" ? () => setPrompt(null) : undefined
            }
            onConfirm={() => {
              const goRecharge = prompt?.title === "余额不足";
              setPrompt(null);
              if (!goRecharge) {
                return;
              }
              // 暂时隐藏原生弹窗，保留已建订单和支付状态，充值返回后继续支付。
              setRecharging(true);
              router.push("/star-recharge");
            }}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{cardPayment ? "盼享卡支付" : "钻石支付"}</Text>
            {state.ordersCreated ? (
              <Text style={styles.hint}>请在5分钟内支付，否则订单自动取消</Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭"
            disabled={paying || switching}
            hitSlop={8}
            onPress={() =>
              onClose(state.ordersCreated ? "ordersCreated" : "previewing")
            }
            style={styles.closeButton}
          >
            <View style={styles.closeIcon}>
              <Dismiss16Regular
                color="rgba(0, 0, 0, 0.2)"
                width={15}
                height={15}
              />
            </View>
          </Pressable>
        </View>

        <View style={styles.rows}>
          <CardPaymentOptions
            cards={cardOptions}
            diamondPayableAmount={currentPreview?.paymentMethods.find((item) => item.code === "DIAMOND")?.payableAmount}
            selectedKey={methodKey(method)}
            disabled={paying || switching || state.ordersCreated}
            onSelect={selectPayment}
          />
          {showDiscounted ? (
            <>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>订单原价</Text>
                <View style={styles.rowValue}>
                  <Text style={styles.totalValue}>{originalTotal}</Text>
                  <Text style={styles.diamondUnit}>钻石</Text>
                </View>
              </View>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{cardPayment ? "盼享卡减免" : "优惠减免"}</Text>
                <View style={styles.rowValue}>
                  <Text style={styles.totalValue}>{discountAmount}</Text>
                  <Text style={styles.diamondUnit}>钻石</Text>
                </View>
              </View>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>实付金额</Text>
                <View style={styles.rowValue}>
                  <Text style={styles.totalValue}>{totalValue}</Text>
                  <Text style={styles.diamondUnit}>钻石</Text>
                </View>
              </View>
            </>
          ) : (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>订单合计</Text>
              <View style={styles.rowValue}>
                <Text style={styles.totalValue}>{totalValue}</Text>
                <Text style={styles.diamondUnit}>钻石</Text>
              </View>
            </View>
          )}
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{cardPayment ? "卡内余额" : "我的钻石"}</Text>
            <View style={styles.rowValue}>
              <Text style={styles.balanceValue}>
                {balance === null ? "..." : balance}
              </Text>
              <Text style={styles.diamondUnit}>钻石</Text>
            </View>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="确认支付"
          accessibilityState={{ disabled: payDisabled }}
          disabled={payDisabled}
          onPress={confirmPay}
          style={({ pressed }) => [
            styles.confirmWrap,
            pressed && !payDisabled && styles.pressed,
            payDisabled && styles.confirmDisabled,
          ]}
        >
          <MatchLinearGradient
            colors={CONFIRM_GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.confirm}
          >
            <Text style={styles.confirmText}>
              {paying ? "支付中..." : "确认支付"}
            </Text>
          </MatchLinearGradient>
        </Pressable>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: "hidden",
  },
  header: {
    minHeight: 56,
    position: "relative",
    paddingTop: 16,
    paddingBottom: 8,
    paddingHorizontal: 16,
    paddingRight: 48,
  },
  headerText: {
    gap: 8,
  },
  title: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
    color: "#0A0A0A",
  },
  hint: {
    fontSize: 12,
    lineHeight: 18,
    color: "#808080",
  },
  closeButton: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  closeIcon: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  rows: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  rowLabel: {
    width: 96,
    fontSize: 14,
    lineHeight: 22,
    color: "#666666",
  },
  rowValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  totalValue: {
    fontSize: 14,
    lineHeight: 22,
    color: "#0A0A0A",
    textAlign: "right",
    ...getDDinProStyle(500),
  },
  balanceValue: {
    fontSize: 14,
    lineHeight: 22,
    ...getDDinProStyle(500),
    color: "#FE1F4C",
    textAlign: "right",
  },
  diamondUnit: {
    fontSize: 11,
    fontWeight: "400",
    color: "#979799",
    lineHeight: 16,
    marginLeft: 2,
  },
  confirmWrap: {
    marginHorizontal: 16,
    marginTop: 8,
  },
  confirm: {
    height: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  confirmText: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
    color: "#FFFFFF",
  },
  confirmDisabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.9,
  },
});
