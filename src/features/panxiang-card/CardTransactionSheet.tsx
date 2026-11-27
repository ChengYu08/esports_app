import { useAuthStore } from "@esports/auth";
import { Checkmark16Regular, Dismiss20Regular, TicketDiagonal24Regular } from "@fluentui/react-native-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "@/core/network/api-client";
import { fetchStarBalance } from "@/features/mine/api/companion-order.api";
import { useStarBalance } from "@/features/mine/hooks/use-star-balance";
import { colors } from "@/shared/theme/tokens";
import { getDDinProStyle } from "@/shared/theme/typography";
import { showGlobalToast, showToast } from "@/shared/ui/app-toast";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { CachedImage } from "@/shared/ui/CachedImage";
import { CARD_QUERY_KEY, panxiangCardApi, type PanxiangCard } from "./panxiang-card.api";
import { consumeCardRechargeDelivery, startCardRecharge } from "./card-recharge-return";
import { canRechargeCard, cardRechargeInput, diamond, RECHARGE_AMOUNT_DIGITS } from "./panxiang-card";

export function CardTransactionSheet({ card, kind, token, visible, onClose, onExited }: {
  card: PanxiangCard;
  kind: "purchase" | "recharge";
  token: string;
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const buying = kind === "purchase";
  const title = buying ? "购买盼享卡" : "续充盼享卡";
  const discount = card.discountText || (card.discountRate != null ? `订单享 ${card.discountRate} 折` : null);
  const userCardId = card.userCardId;
  const detail = useQuery({
    queryKey: [...CARD_QUERY_KEY, "detail", token, userCardId],
    enabled: visible && !buying && userCardId != null,
    queryFn: ({ signal }) => panxiangCardApi.detail(userCardId!, token, signal),
    staleTime: 0,
  });
  const liveCard = detail.data ?? card;
  const minimum = Math.max(1, Math.ceil(diamond(liveCard.rechargeMin)));
  const [entry, setEntry] = useState<string | null>(null);
  const amount = buying ? diamond(card.price) : Number(entry ?? minimum);
  const [agreed, setAgreed] = useState(false);
  const [prompt, setPrompt] = useState<"confirm" | "balance" | null>(null);
  const [balanceError, setBalanceError] = useState(false);
  const [balanceAttempt, setBalanceAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const rechargeIdRef = useRef<string | null>(null);
  const confirmedBalanceRef = useRef<number | null>(null);
  const [returningFromRecharge, setReturningFromRecharge] = useState(false);
  const balance = useStarBalance(token, visible, {
    refreshKey: balanceAttempt,
    onError: () => setBalanceError(true),
  });
  const available = buying || (detail.isSuccess && !detail.isFetching && canRechargeCard(liveCard));
  const validAmount = Number.isFinite(amount) && (buying ? amount >= 0 : Number.isSafeInteger(amount) && amount >= minimum);
  const canSubmit = agreed && validAmount && available;
  const disabled = !canSubmit || balance === null || balanceError || submitting || returningFromRecharge;

  function retryBalance() {
    setBalanceError(false);
    setBalanceAttempt((attempt) => attempt + 1);
  }

  function openProtocol() {
    router.push({ pathname: "/panxiang-card/protocol", params: { kind: "agreement" } });
  }

  async function submit(walletBalance: number, confirmedCard?: PanxiangCard) {
    const ready = confirmedCard
      ? agreed && validAmount && canRechargeCard(confirmedCard) && amount >= diamond(confirmedCard.rechargeMin)
      : canSubmit;
    if (submittingRef.current || !ready || useAuthStore.getState().accessToken !== token) {
      return;
    }
    if (walletBalance < amount) {
      setPrompt("balance");
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (buying) {
        await panxiangCardApi.purchase(card.cardId, token);
      } else if (userCardId != null) {
        await panxiangCardApi.recharge(userCardId, amount, token);
      }
      queryClient.invalidateQueries({ queryKey: CARD_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ["pay", "starBalance"] });
      queryClient.invalidateQueries({ queryKey: ["pay", "chargeRecords"] });
      onClose();
      showGlobalToast(buying ? "盼享卡购买成功！" : "续充成功！");
    } catch (error) {
      if (error instanceof ApiError && (error.code === "STAR_NOT_ENOUGH" || error.message.includes("钻石余额不足"))) {
        setPrompt("balance");
      } else {
        showToast(error instanceof Error ? error.message : `${title}失败`);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const resumeCheckout = useEffectEvent(async (signal: AbortSignal) => {
    const rechargeId = rechargeIdRef.current;
    if (rechargeId === null) {
      if (returningFromRecharge) {
        setReturningFromRecharge(false);
      }
      return;
    }
    rechargeIdRef.current = null;
    if (!consumeCardRechargeDelivery(rechargeId) || !agreed || !validAmount) {
      setReturningFromRecharge(false);
      return;
    }
    try {
      const [walletBalance, currentCard] = await Promise.all([
        fetchStarBalance(token),
        buying ? undefined : detail.refetch({ throwOnError: true }).then((result) => result.data),
      ]);
      if (signal.aborted || useAuthStore.getState().accessToken !== token) {
        return;
      }
      if (walletBalance < amount) {
        showToast("余额仍不足，请继续充值");
      } else if (buying) {
        confirmedBalanceRef.current = walletBalance;
        setPrompt("confirm");
      } else if (currentCard && canRechargeCard(currentCard) && amount >= diamond(currentCard.rechargeMin)) {
        await submit(walletBalance, currentCard);
      } else {
        showToast("盼享卡续充条件已变更，请重新确认");
      }
    } catch {
      if (!signal.aborted) {
        showToast("充值结果校验失败，请重新确认");
      }
    } finally {
      if (!signal.aborted) {
        setReturningFromRecharge(false);
      }
    }
  });

  useEffect(() => {
    if (!visible) {
      return;
    }
    const controller = new AbortController();
    const frame = requestAnimationFrame(() => resumeCheckout(controller.signal));
    return () => {
      cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [visible]);

  function requestSubmit() {
    confirmedBalanceRef.current = null;
    if (disabled || balance === null) {
      return;
    }
    if (balance < amount) {
      setPrompt("balance");
    } else if (buying) {
      setPrompt("confirm");
    } else {
      submit(balance);
    }
  }

  function confirmPrompt() {
    if (prompt === "balance") {
      const rechargeId = startCardRecharge();
      rechargeIdRef.current = rechargeId;
      setReturningFromRecharge(true);
      router.push({
        pathname: "/star-recharge",
        params: { shortfall: String(Math.max(0, amount - (balance ?? 0))), cardRechargeId: rechargeId },
      });
    } else {
      const walletBalance = confirmedBalanceRef.current ?? balance;
      confirmedBalanceRef.current = null;
      if (walletBalance !== null) {
        submit(walletBalance);
      }
    }
    setPrompt(null);
  }

  function closeSheet() {
    if (prompt) {
      setPrompt(null);
    } else if (!submittingRef.current && !returningFromRecharge) {
      onClose();
    }
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={closeSheet}
      onExited={onExited}
      dismissOnBackdropPress={!submitting && !returningFromRecharge}
      keyboardAvoiding
      scrollable
      contentStyle={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
      overlay={
        <AppPrompt
          inline
          visible={prompt !== null}
          title={prompt === "confirm" ? "确认购买" : "钻石余额不足"}
          message={prompt === "confirm" ? `确定花费 ${amount} 钻石购买「${card.cardName}」吗？` : "请充值账户钻石后再试"}
          confirmText={prompt === "confirm" ? "确认购买" : "去充值"}
          cancelText="取消"
          onCancel={() => setPrompt(null)}
          onConfirm={confirmPrompt}
        />
      }
    >
      <View style={styles.header}>
        <Text numberOfLines={1} style={styles.title}>{title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭"
          disabled={submitting}
          onPress={closeSheet}
          style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
        >
          <Dismiss20Regular width={20} height={20} color={colors.textSecondary} />
        </Pressable>
      </View>
      <View style={styles.body}>
        <View style={styles.cardSummary}>
          <View style={styles.thumbnail}>
            {card.bgUrl ? (
              <CachedImage source={card.bgUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <TicketDiagonal24Regular width={24} height={24} color={colors.brand} />
            )}
          </View>
          <View style={styles.cardInfo}>
            <Text numberOfLines={2} style={styles.cardName}>{card.cardName}</Text>
            {discount ? <Text numberOfLines={2} style={styles.cardSubtitle}>{discount}</Text> : null}
          </View>
        </View>

        {!buying ? (
          <View style={styles.rechargeField}>
            <Text style={styles.fieldLabel}>续充金额</Text>
            <View style={styles.inputRow}>
              <TextInput
                accessibilityLabel="续充钻石数量"
                keyboardType="number-pad"
                value={entry ?? String(minimum)}
                onChangeText={(value) => setEntry(cardRechargeInput(value))}
                onBlur={() => {
                  if (entry) {
                    setEntry(String(Math.max(minimum, Number(entry))));
                  }
                }}
                editable={!submitting && !returningFromRecharge}
                maxLength={RECHARGE_AMOUNT_DIGITS}
                style={styles.input}
              />
              <Text style={styles.label}>钻石</Text>
            </View>
            {detail.isError ? (
              <Pressable accessibilityRole="button" onPress={() => detail.refetch()}>
                <Text style={styles.link}>卡详情加载失败，重试</Text>
              </Pressable>
            ) : detail.isSuccess && !available && !detail.isFetching ? (
              <Text style={styles.hint}>这张卡当前不可续充</Text>
            ) : (
              <Text style={[styles.hint, entry !== null && entry !== "" && !validAmount && styles.error]}>
                最低续充 {minimum} 钻石
              </Text>
            )}
          </View>
        ) : null}

        <View style={styles.amounts}>
          <View style={styles.amountRow}>
            <Text style={styles.label}>{buying ? "购卡金额" : "卡内余额"}</Text>
            <DiamondAmount value={buying ? amount : diamond(liveCard.balance)} emphasized={buying} />
          </View>
          <View style={[styles.amountRow, styles.amountDivider]}>
            <Text style={styles.label}>账户余额</Text>
            {balanceError ? (
              <Pressable accessibilityRole="button" onPress={retryBalance} hitSlop={8}>
                <Text style={styles.link}>加载失败，重试</Text>
              </Pressable>
            ) : balance === null ? (
              <Text style={styles.hint}>加载中…</Text>
            ) : (
              <DiamondAmount value={balance} />
            )}
          </View>
        </View>

        <View style={styles.footer}>
          <View style={styles.agreement}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel="已阅读并同意盼享卡服务协议"
              accessibilityState={{ checked: agreed }}
              disabled={submitting || returningFromRecharge}
              onPress={() => setAgreed((value) => !value)}
              style={styles.agreementToggle}
            >
              <View style={[styles.checkbox, agreed && styles.checkboxChecked]}>
                {agreed ? <Checkmark16Regular width={14} height={14} color={colors.surface} /> : null}
              </View>
              <Text style={styles.label}>已阅读并同意</Text>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={openProtocol} disabled={submitting} style={styles.agreementLink}>
              <Text style={styles.link}>《盼享卡服务协议》</Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled, busy: submitting }}
            disabled={disabled}
            onPress={requestSubmit}
            style={({ pressed }) => [styles.submit, disabled && styles.submitDisabled, pressed && styles.pressed]}
          >
            <Text style={[styles.submitText, disabled && styles.submitTextDisabled]}>
              {submitting || returningFromRecharge ? "处理中…" : buying ? "确认购买" : "确认续充"}
            </Text>
          </Pressable>
        </View>
      </View>
    </BottomSheet>
  );
}

function DiamondAmount({ value, emphasized = false }: { value: number; emphasized?: boolean }) {
  return (
    <Text style={styles.diamondValue}>
      <Text style={[styles.diamondNumber, emphasized && styles.diamondNumberEmphasized]}>{value}</Text>
      <Text style={styles.diamondUnit}> 钻石</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden" },
  header: { minHeight: 56, paddingHorizontal: 52, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 17, lineHeight: 24, fontWeight: "700", color: colors.text },
  closeButton: {
    position: "absolute",
    top: 6,
    right: 10,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { paddingHorizontal: 20, gap: 14 },
  cardSummary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    backgroundColor: "#F6F7FA",
    borderRadius: 12,
  },
  thumbnail: {
    width: 68,
    height: 48,
    borderRadius: 8,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFE8EE",
  },
  cardInfo: { flex: 1, gap: 3 },
  cardName: { fontSize: 15, lineHeight: 22, fontWeight: "600", color: colors.text },
  cardSubtitle: { fontSize: 12, lineHeight: 18, color: colors.textSecondary },
  amounts: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingHorizontal: 14 },
  amountRow: { minHeight: 46, paddingVertical: 7, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  amountDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  label: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  diamondValue: { flexShrink: 1, textAlign: "right" },
  diamondNumber: { ...getDDinProStyle(600), fontSize: 18, lineHeight: 24, color: colors.text },
  diamondNumberEmphasized: { ...getDDinProStyle(700), fontSize: 24, lineHeight: 30, color: colors.brand },
  diamondUnit: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  rechargeField: { gap: 7 },
  fieldLabel: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: "600" },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    paddingHorizontal: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
  },
  input: { ...getDDinProStyle(600), flex: 1, minHeight: 46, fontSize: 20, color: colors.text, paddingVertical: 0 },
  hint: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  error: { color: colors.brand },
  footer: { gap: 6 },
  agreement: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  agreementToggle: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 7 },
  agreementLink: { minHeight: 38, justifyContent: "center" },
  checkbox: { width: 18, height: 18, borderWidth: 1, borderColor: "#B3B5BB", borderRadius: 4, alignItems: "center", justifyContent: "center" },
  checkboxChecked: { backgroundColor: colors.brand, borderColor: colors.brand },
  link: { color: colors.brand, fontSize: 13, lineHeight: 20, fontWeight: "600" },
  submit: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  submitDisabled: { backgroundColor: "#F0F1F3" },
  submitText: { color: colors.surface, fontSize: 15, lineHeight: 22, fontWeight: "600" },
  submitTextDisabled: { color: colors.textSecondary },
  pressed: { opacity: 0.8 },
});
