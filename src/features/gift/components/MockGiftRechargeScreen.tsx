import { APP_LINKS } from "@/core/config/links";
import { WalletCurrencyIcon } from "@/features/mine/components/WalletBalanceCard";
import { openInAppWebView } from "@/shared/navigation/open-web-view";
import { getDDinProStyle } from "@/shared/theme/typography";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MOCK_RECHARGE_AMOUNT, rechargeMockGiftBalance, useMockGiftBalance } from "../gift.mock";

const headerBg = require("../../../../assets/images/star-recharge-header-bg.png");
const DIAMONDS_PER_YUAN = 10;
const OFFER_ROWS = [[6, 30, 50], [100, 300, 500]] as const;

export function MockGiftRechargeScreen() {
  const insets = useSafeAreaInsets();
  const { shortfall } = useLocalSearchParams<{ shortfall?: string }>();
  const userId = useAuthStore((state) => state.user?.id);
  const balance = useMockGiftBalance(userId ?? "");
  const [preset, setPreset] = useState<number | null>(MOCK_RECHARGE_AMOUNT / DIAMONDS_PER_YUAN);
  const [custom, setCustom] = useState("");
  const [agreed, setAgreed] = useState(false);
  const recharged = useRef(false);
  const customDiamonds = Math.round((Number(custom) || 0) * DIAMONDS_PER_YUAN);
  const diamonds = preset === null ? customDiamonds : preset * DIAMONDS_PER_YUAN;
  const price = diamonds / DIAMONDS_PER_YUAN;
  const shortage = Number(shortfall);
  const canPay = Boolean(userId && price > 0 && agreed);

  function recharge() {
    if (!userId || !canPay || recharged.current) {
      return;
    }
    try {
      recharged.current = true;
      rechargeMockGiftBalance(userId, diamonds);
      showToast("模拟充值成功");
      router.back();
    } catch (cause) {
      recharged.current = false;
      showToast(cause instanceof Error ? cause.message : "模拟充值失败");
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Image source={headerBg} contentFit="fill" pointerEvents="none" style={styles.headerBackground} />
      <ScreenHeader title="钻石充值" onBack={router.back} backgroundColor="transparent" style={{ paddingTop: insets.top, height: insets.top + 44 }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.balance}>{userId ? balance : "--"}</Text>
          <Text style={styles.balanceLabel}>我的钻石余额</Text>
        </View>
        <View style={styles.content}>
          <Text style={styles.sectionTitle}>请选择购买数量</Text>
          {Number.isFinite(shortage) && shortage > 0 ? (
            <Text style={styles.description}>还需充值 <Text style={styles.highlight}>{shortage}钻石</Text> 以购买本次服务</Text>
          ) : (
            <Text style={styles.description}>模拟充值</Text>
          )}
          <View style={styles.offers}>
            {OFFER_ROWS.map((row) => (
              <View key={row[0]} style={styles.offerRow}>
                {row.map((yuan) => (
                  <Pressable
                    key={yuan}
                    accessibilityRole="button"
                    accessibilityLabel={`${yuan * DIAMONDS_PER_YUAN} 钻石，${yuan} 元`}
                    accessibilityState={{ selected: preset === yuan }}
                    onPress={() => {
                      setPreset(yuan);
                      Keyboard.dismiss();
                    }}
                    style={[styles.offer, preset === yuan && styles.selected]}
                  >
                    <View style={styles.amountRow}>
                      <WalletCurrencyIcon currency="diamond" />
                      <Text style={styles.amount}>{yuan * DIAMONDS_PER_YUAN}</Text>
                    </View>
                    <Text style={styles.price}>¥{yuan}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
            <View style={[styles.custom, preset === null && styles.selected]}>
              <View style={styles.amountRow}>
                <WalletCurrencyIcon currency="diamond" />
                <Text style={styles.amount}>{customDiamonds}</Text>
              </View>
              <TextInput
                accessibilityLabel="输入人民币金额"
                placeholder="输入人民币金额"
                placeholderTextColor="#C8C8CC"
                inputMode="decimal"
                returnKeyType="done"
                maxLength={8}
                style={styles.input}
                value={custom}
                onFocus={() => setPreset(null)}
                onChangeText={(value) => {
                  const amount = value.replace(",", ".");
                  if (/^\d{0,6}(?:\.\d?)?$/.test(amount)) {
                    setPreset(null);
                    setCustom(amount);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.agreement}>
          <Pressable
            accessibilityLabel="同意盼之电竞购买须知"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            hitSlop={8}
            onPress={() => setAgreed((value) => !value)}
            style={[styles.checkbox, agreed && styles.checked]}
          >
            {agreed ? <Text style={styles.checkmark}>✓</Text> : null}
          </Pressable>
          <Text style={styles.agreementText}>
            支付即同意
            <Text style={styles.link} onPress={() => openInAppWebView(APP_LINKS.rechargeAgreement, "盼之电竞购买须知")}>《盼之电竞购买须知》</Text>
            及其他相关协议
          </Text>
        </View>
        <Pressable accessibilityRole="button" disabled={!canPay} onPress={recharge} style={[styles.pay, (!userId || price <= 0) && styles.disabled]}>
          <Text style={styles.payText}>{`确认支付 ¥${price}`}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  headerBackground: { position: "absolute", top: 0, width: "100%", aspectRatio: 375 / 276 },
  scroll: { flexGrow: 1 },
  hero: { alignItems: "center", gap: 4, paddingTop: 16, paddingBottom: 12 },
  balance: { color: "#0D0D0F", fontSize: 32, lineHeight: 38, fontWeight: "600", fontVariant: ["tabular-nums"] },
  balanceLabel: { color: "#656566", fontSize: 12, lineHeight: 18 },
  content: { flexGrow: 1, backgroundColor: "#FFFFFF", padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  sectionTitle: { color: "#0D0D0F", fontSize: 14, fontWeight: "600", lineHeight: 22 },
  description: { color: "#88888B", fontSize: 12, lineHeight: 18, marginTop: 4, marginBottom: 12 },
  highlight: { color: "#FE1F4C" },
  offers: { gap: 8 },
  offerRow: { flexDirection: "row", gap: 8 },
  offer: { flex: 1, minHeight: 74, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 8, borderWidth: 1, borderColor: "transparent", backgroundColor: "#F5F6F7" },
  selected: { borderColor: "#FF708D", backgroundColor: "#FFF5F7" },
  amountRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  amount: { color: "#0D0D0F", fontSize: 18, lineHeight: 24, ...getDDinProStyle(700) },
  price: { color: "#656566", fontSize: 12, lineHeight: 18 },
  custom: { paddingHorizontal: 16, minHeight: 40, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "transparent", backgroundColor: "#F5F6F7" },
  input: { flex: 1, color: "#0D0D0F", fontSize: 14, lineHeight: 22, textAlign: "right", paddingVertical: 4 },
  footer: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 8, gap: 16 },
  agreement: { flexDirection: "row", alignItems: "center", gap: 6 },
  checkbox: { width: 14, height: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#C6C6CA", borderRadius: 7 },
  checked: { backgroundColor: "#FE1F4C", borderColor: "#FE1F4C" },
  checkmark: { color: "#FFFFFF", fontSize: 10, lineHeight: 12 },
  agreementText: { flex: 1, color: "#7F7F80", fontSize: 12, lineHeight: 18 },
  link: { color: "#0D0D0F" },
  pay: { minHeight: 42, borderRadius: 8, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.6 },
  payText: { color: "#FFFFFF", fontSize: 14, fontWeight: "500", lineHeight: 22 },
});
