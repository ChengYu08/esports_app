import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { router, useIsFocused } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchStarBalance, payCompanionOrder } from "@/features/mine/api/companion-order.api";
import { StarNotEnoughError } from "@/features/match/api/match.api";
import { CardTransactionSheet } from "@/features/panxiang-card/CardTransactionSheet";
import { CARD_QUERY_KEY, panxiangCardApi, type PanxiangCard } from "@/features/panxiang-card/panxiang-card.api";
import { canRechargeCard } from "@/features/panxiang-card/panxiang-card";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { formatStar } from "../free-amount";
import { fetchOrderDetail } from "../order.api";
import type { OrderItemModel } from "../order.types";

type PaymentPrompt = {
  title: string;
  message: string;
  action?: { label: string; run: () => void };
};

type CardRecharge = {
  card: PanxiangCard;
  phase: "opening" | "visible" | "closing";
};

export function StarPaymentPrompt({
  item,
  token,
  onClose,
  onPaid,
}: {
  item: OrderItemModel | null;
  token: string | null;
  onClose: () => void;
  onPaid: () => void;
}) {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const cardPayment = item?.payMethodCode === "PANXIANG_CARD";
  const cardTotal = item?.cardDeductAmount ?? (
    Number(item?.realPayAmount) > 0 ? Number(item?.realPayAmount) : item?.totalPrice
  );
  const cardDiscount = cardPayment ? item?.discountAmount ?? 0 : 0;
  const [balance, setBalance] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);
  const [prompt, setPrompt] = useState<PaymentPrompt | null>(null);
  const [cardRecharge, setCardRecharge] = useState<CardRecharge | null>(null);
  const payingRef = useRef(false);
  const [balanceAttempt, setBalanceAttempt] = useState(0);
  const [balanceFailed, setBalanceFailed] = useState(false);

  useEffect(() => {
    if (!item || !token || cardPayment) {
      return;
    }
    let active = true;
    fetchStarBalance(token)
      .then((value) => {
        if (active) {
          setBalance(value);
          setBalanceFailed(false);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setBalanceFailed(true);
          setPrompt({
            title: "余额加载失败",
            message: error instanceof Error ? error.message : "请稍后重试",
            action: {
              label: "重试",
              run: () => {
                setBalanceFailed(false);
                setBalanceAttempt((value) => value + 1);
              },
            },
          });
        }
      });
    return () => { active = false; };
  }, [item, token, cardPayment, balanceAttempt]);

  function showDiamondBalancePrompt() {
    setPrompt({
      title: "余额不足",
      message: "当前钻石余额不足，请充值后再支付",
      action: {
        label: "去充值",
        run: () => {
          onClose();
          router.push("/star-recharge");
        },
      },
    });
  }

  async function showCardBalancePrompt(order: OrderItemModel, sessionToken: string) {
    const insufficientBalancePrompt = { title: "支付失败", message: "盼享卡余额不足" };
    let card: PanxiangCard | undefined;
    try {
      // 弹窗持有的订单可能早于接口更新或卡状态变更，余额不足后必须读取最新绑定信息。
      const latestOrder = await fetchOrderDetail(order.id, sessionToken);
      const userCardId = latestOrder.userCardId;
      if (latestOrder.payMethodCode !== "PANXIANG_CARD"
        || (typeof userCardId !== "string" && typeof userCardId !== "number")
        || String(userCardId).trim() === "") {
        setPrompt({ title: "支付失败", message: "卡内余额不足，暂时无法查询续存资格，请刷新订单后重试" });
        return;
      }
      if (latestOrder.allowRecharge === false) {
        setPrompt(insufficientBalancePrompt);
        return;
      }
      // 续存弹窗所需余额和卡状态仍以原卡实时详情为准。
      card = await panxiangCardApi.detail(userCardId, sessionToken);
    } catch {
      setPrompt({ title: "支付失败", message: "卡内余额不足，暂时无法查询续存资格，请稍后重试" });
      return;
    }
    if (card && canRechargeCard(card)) {
      const rechargeCard = card;
      setPrompt({
        title: "卡内余额不足",
        message: "请续存订单绑定的盼享卡后再支付",
        action: {
          label: "去续存",
          run: () => setCardRecharge({ card: rechargeCard, phase: "opening" }),
        },
      });
      return;
    }
    setPrompt(insufficientBalancePrompt);
  }

  const pay = async () => {
    if (!item || !token || payingRef.current || cardRecharge) {
      return;
    }
    const total = Number(item.totalPrice) || 0;
    if (!cardPayment && (balance ?? 0) < total) {
      showDiamondBalancePrompt();
      return;
    }
    payingRef.current = true;
    setPaying(true);
    try {
      await payCompanionOrder(Number(item.id), token);
      if (cardPayment) {
        queryClient.invalidateQueries({ queryKey: CARD_QUERY_KEY });
      }
      onPaid();
    } catch (error) {
      // 卡扣款的业务异常沿用服务端的余额不足文案。
      if (cardPayment && error instanceof Error && error.message === "盼享卡余额不足") {
        await showCardBalancePrompt(item, token);
        return;
      }
      if (!cardPayment && error instanceof StarNotEnoughError) {
        showDiamondBalancePrompt();
        return;
      }
      const errorMessage = error instanceof Error ? error.message : "支付失败";
      setPrompt({ title: "支付失败", message: errorMessage });
    } finally {
      payingRef.current = false;
      setPaying(false);
    }
  };

  return (
    <>
      <BottomSheet
        scrollable
        visible={Boolean(item) && cardRecharge === null}
        onExited={() => {
          if (cardRecharge?.phase === "opening") {
            setCardRecharge({ ...cardRecharge, phase: "visible" });
          }
        }}
        onClose={() => {
          if (prompt) {
            setPrompt(null);
          } else if (!payingRef.current && !cardRecharge) {
            onClose();
          }
        }}
        dismissOnBackdropPress={!paying && !cardRecharge}
        contentStyle={[
          styles.paymentSheet,
          { paddingBottom: 24 + insets.bottom },
        ]}
        overlay={
          <AppPrompt
            inline
            visible={Boolean(prompt)}
            title={prompt?.title ?? "支付提示"}
            message={prompt?.message ?? ""}
            confirmText={prompt?.action?.label ?? "知道了"}
            cancelText={prompt?.action ? "取消" : undefined}
            onCancel={prompt?.action ? () => setPrompt(null) : undefined}
            onConfirm={() => {
              setPrompt(null);
              prompt?.action?.run();
            }}
          />
        }
      >
        <Text style={styles.paymentTitle}>{cardPayment ? "盼享卡支付" : "钻石支付"}</Text>
        <Text style={styles.paymentAmount}>
          {cardPayment ? "实付" : "支付"} {(cardPayment ? cardTotal : item?.totalPrice) ?? 0} 钻石
        </Text>
        {cardDiscount > 0 ? (
          <Text style={styles.paymentBalance}>
            订单原价 {item?.totalPrice} 钻石 · 盼享卡减免 {formatStar(cardDiscount)} 钻石
          </Text>
        ) : null}
        <Text style={styles.paymentBalance}>
          {cardPayment
            ? item?.cardName ?? "盼享卡"
            : `当前余额：${balance === null ? (balanceFailed ? "加载失败" : "加载中...") : `${balance} 钻石`}`}
        </Text>
        <View style={styles.paymentActions}>
          <Pressable
            style={styles.paymentCancel}
            disabled={paying || cardRecharge !== null}
            onPress={onClose}
          >
            <Text>取消</Text>
          </Pressable>
          <Pressable
            style={styles.paymentConfirm}
            accessibilityLabel="确认支付"
            disabled={paying || cardRecharge !== null || (!cardPayment && balance === null)}
            onPress={pay}
          >
            <Text style={styles.paymentConfirmText}>
              {paying ? "支付中..." : "确认支付"}
            </Text>
          </Pressable>
        </View>
      </BottomSheet>
      {item && token && cardRecharge && cardRecharge.phase !== "opening" ? (
        <CardTransactionSheet
          card={cardRecharge.card}
          kind="recharge"
          token={token}
          visible={focused && cardRecharge.phase === "visible"}
          onClose={() => setCardRecharge({ ...cardRecharge, phase: "closing" })}
          onExited={() => {
            if (cardRecharge.phase === "closing") {
              setCardRecharge(null);
            }
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  paymentSheet: {
    padding: 24,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: "#fff",
  },
  paymentTitle: {
    color: "#111",
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  paymentAmount: {
    marginTop: 24,
    color: "#111",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  paymentBalance: {
    marginTop: 12,
    color: "#777",
    fontSize: 14,
    textAlign: "center",
  },
  paymentActions: { flexDirection: "row", gap: 12, marginTop: 24 },
  paymentCancel: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F5F5F5",
  },
  paymentConfirm: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FF3158",
  },
  paymentConfirmText: { color: "#fff", fontWeight: "600" },
});
