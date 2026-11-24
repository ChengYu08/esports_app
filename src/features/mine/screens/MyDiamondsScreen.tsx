import { PRIVATE_GIFT_MOCK_ENABLED, useMockGiftBalance, useMockWallet } from "@/features/gift/gift.mock";
import { useGiftWallet } from "@/features/gift/use-gift-wallet";
import { EmptyState } from "@/shared/ui/AsyncStates";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showGlobalToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { WalletBalanceCard } from "../components/WalletBalanceCard";
import { WalletExchangeDialog } from "../components/WalletExchangeDialog";
import { openWalletRecharge } from "../wallet-navigation";

export default function MyDiamondsScreen() {
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id) ?? "";
  const cachedBalance = useAuthStore((state) => state.user?.starBalance);
  const mockBalance = useMockGiftBalance(userId);
  const mockWallet = useMockWallet(userId);
  const wallet = useGiftWallet();
  const bambooBalance = PRIVATE_GIFT_MOCK_ENABLED ? mockWallet.bamboo : wallet.data?.bambooBalance ?? null;
  const exchangeBalance = PRIVATE_GIFT_MOCK_ENABLED ? mockWallet.bamboo : wallet.data?.availableBamboo;
  const [exchangeUserId, setExchangeUserId] = useState<string | null>(null);

  const canExchange = Boolean(token && userId && exchangeBalance != null);
  const closeExchange = () => setExchangeUserId(null);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="我的钱包" onBack={router.back} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
      {token && userId ? (
        <ScrollView contentContainerStyle={[styles.cards, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <WalletBalanceCard
            currency="diamond"
            balance={PRIVATE_GIFT_MOCK_ENABLED ? mockBalance : (wallet.data?.diamondBalance ?? cachedBalance ?? null)}
            onDetails={() => router.push({ pathname: "/wallet-details", params: { currency: "diamond" } })}
            onAction={openWalletRecharge}
          />
          <WalletBalanceCard
            currency="bamboo"
            balance={bambooBalance}
            onDetails={() => router.push({ pathname: "/wallet-details", params: { currency: "bamboo" } })}
            onAction={() => setExchangeUserId(userId)}
            actionDisabled={!canExchange}
          />
        </ScrollView>
      ) : (
        <EmptyState message="请先登录后查看钱包" />
      )}
      {canExchange && token && exchangeUserId === userId && typeof exchangeBalance === "number" ? (
        <WalletExchangeDialog
          userId={userId}
          balance={exchangeBalance}
          token={token}
          onClose={closeExchange}
          onSuccess={() => {
            closeExchange();
            showGlobalToast("兑换成功");
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F7F7" },
  cards: { padding: 16, gap: 14 },
});
