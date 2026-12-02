import type { WalletCurrency } from "@/features/gift/gift.api";
import { getDDinProStyle } from "@/shared/theme/typography";
import { ChevronRight16Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

const diamondIcon = require("../../../../assets/gift/gift-diamond.png");
const bambooIcon = require("../../../../assets/svgs/bamboo.svg");
const diamondCardIcon = require("../../../../assets/mine/wallet-diamond-white.png");
const diamondBackground = require("../../../../assets/mine/wallet-diamond-bg.png");
const bambooBackground = require("../../../../assets/mine/wallet-bamboo-bg.png");
const summaryBackground = require("../../../../assets/mine/wallet-summary-bg.png");

export function WalletCurrencyIcon({ currency, white = false, size = 16 }: {
  currency: WalletCurrency;
  white?: boolean;
  size?: number;
}) {
  const source = currency === "diamond" ? (white ? diamondCardIcon : diamondIcon) : bambooIcon;
  return (
    <Image
      source={source}
      style={{ width: size, height: size, tintColor: white && currency === "bamboo" ? "#FFFFFF" : undefined }}
      contentFit="contain"
    />
  );
}

export function WalletBalanceCard({ currency, balance, pendingBalance, onDetails, onAction, actionDisabled }: {
  currency: WalletCurrency;
  balance: number | string | null;
  pendingBalance?: number | string | null;
  onDetails: () => void;
  onAction: () => void;
  actionDisabled?: boolean;
}) {
  const diamond = currency === "diamond";
  const title = diamond ? "钻石" : "竹子";
  const action = diamond ? "充值" : "兑换";
  return (
    <View style={[styles.currencyCard, diamond ? styles.diamondCard : styles.bambooCard]}>
      <Image
        source={diamond ? diamondBackground : bambooBackground}
        contentFit="fill"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.cardHeader, !diamond && styles.bambooHeader]}>
        <View style={styles.headerCopy}>
          <View style={styles.inline}>
            <WalletCurrencyIcon currency={currency} white size={20} />
            <Text style={styles.cardTitle}>{title}</Text>
          </View>
          {!diamond ? (
            <Text numberOfLines={1} adjustsFontSizeToFit style={styles.exchangeHint}>兑换比例 1:1，仅支持竹子兑换钻石</Text>
          ) : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title}明细`} onPress={onDetails} hitSlop={6} style={styles.inline}>
          <Text style={styles.cardDetail}>明细</Text>
          <ChevronRight16Regular color="#FFFFFF" width={14} height={14} />
        </Pressable>
      </View>
      <View style={[styles.cardBody, !diamond && styles.bambooBody]}>
        {diamond ? (
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.cardBalance}>{balance ?? "--"}</Text>
        ) : (
          <View style={styles.balanceGroup}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={styles.cardBalance}>{balance ?? "--"}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={styles.pendingBalance}>{`待结算竹子 ${pendingBalance ?? "--"}`}</Text>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={diamond ? "钻石充值" : "兑换钻石"}
          accessibilityState={{ disabled: actionDisabled }}
          disabled={actionDisabled}
          onPress={onAction}
          style={[styles.cardAction, actionDisabled && styles.disabled]}
        >
          <Text style={[styles.actionText, !diamond && styles.bambooText]}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function MineWalletSummary({ diamondBalance, bambooBalance, onWallet, onRecharge }: {
  diamondBalance: number | string | null;
  bambooBalance: number | string | null;
  onWallet: () => void;
  onRecharge: () => void;
}) {
  return (
    <View style={styles.summary}>
      <Image source={summaryBackground} contentFit="fill" pointerEvents="none" style={StyleSheet.absoluteFill} />
      <Pressable accessibilityRole="button" accessibilityLabel="我的钱包" onPress={onWallet} style={styles.summaryHeader}>
        <Text style={styles.summaryTitle}>我的钱包</Text>
        <ChevronRight16Regular color="#656566" width={16} height={16} />
      </Pressable>
      <View style={styles.summaryBalances}>
        <SummaryBalance currency="diamond" title="钻石" balance={diamondBalance} />
        <View style={styles.summaryDivider} />
        <SummaryBalance currency="bamboo" title="竹子" balance={bambooBalance} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="钻石充值" onPress={onRecharge} style={styles.summaryRecharge}>
        <Text style={styles.rechargeLabel}>钻石充值</Text>
        <View style={styles.rechargePill}><Text style={styles.rechargeText}>充值</Text></View>
      </Pressable>
    </View>
  );
}

function SummaryBalance({ currency, title, balance }: { currency: WalletCurrency; title: string; balance: number | string | null }) {
  return (
    <View style={styles.summaryBalance}>
      <View style={styles.inline}>
        <WalletCurrencyIcon currency={currency} />
        <Text style={styles.summaryCurrency}>{title}</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.summaryAmount}>{balance ?? "--"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  currencyCard: { minHeight: 132, borderRadius: 12, overflow: "hidden" },
  diamondCard: { backgroundColor: "#FC2949" },
  bambooCard: { backgroundColor: "#4BD276" },
  cardHeader: { paddingHorizontal: 16, height: 46, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bambooHeader: { height: "auto", minHeight: 54, paddingVertical: 9, gap: 12 },
  headerCopy: { flex: 1, minWidth: 0 },
  cardTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "500", lineHeight: 22 },
  exchangeHint: { marginTop: 4, color: "#FFFFFF", fontSize: 10, lineHeight: 14 },
  cardDetail: { color: "#FFFFFF", fontSize: 14, lineHeight: 22 },
  cardBody: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexGrow: 1, gap: 12, padding: 16 },
  // 两行余额共56px，上下各15px，余额区域保持86px高度。
  bambooBody: { paddingVertical: 15 },
  balanceGroup: { flex: 1, minWidth: 0 },
  cardBalance: { flexShrink: 1, color: "#FFFFFF", fontSize: 32, lineHeight: 38, ...getDDinProStyle(600) },
  pendingBalance: { color: "#FFFFFF", fontSize: 12, lineHeight: 18 },
  cardAction: { backgroundColor: "#FFFFFF", minWidth: 60, minHeight: 30, paddingHorizontal: 12, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  actionText: { color: "#FE1F4C", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  bambooText: { color: "#40C971" },
  disabled: { opacity: 0.6 },
  summary: { marginHorizontal: 12, marginBottom: 16, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, borderRadius: 12, overflow: "hidden", gap: 11, backgroundColor: "#FFE4E8" },
  summaryHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 18 },
  summaryTitle: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  summaryBalances: { flexDirection: "row", alignItems: "center", gap: 16 },
  summaryBalance: { flex: 1, minWidth: 0, gap: 2 },
  summaryCurrency: { color: "#656566", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  summaryAmount: { color: "#0D0D0F", fontSize: 24, lineHeight: 30, ...getDDinProStyle(600) },
  summaryDivider: { width: StyleSheet.hairlineWidth, height: 42, backgroundColor: "#0000001A" },
  summaryRecharge: { minHeight: 38, paddingHorizontal: 8, paddingLeft: 16, backgroundColor: "#FFFFFF4D", borderRadius: 24, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rechargeLabel: { color: "#0D0D0F", fontSize: 12, lineHeight: 18 },
  rechargePill: { minWidth: 48, minHeight: 22, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#FE1F4C" },
  rechargeText: { color: "#FFFFFF", fontSize: 12, lineHeight: 18, fontWeight: "500" },
});
