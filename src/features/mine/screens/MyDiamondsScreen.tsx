import { PRIVATE_GIFT_MOCK_ENABLED, useMockGiftBalance } from "@/features/gift/gift.mock";
import { fetchStarBalance } from "@/features/mine/api/companion-order.api";
import { EmptyState } from "@/shared/ui/AsyncStates";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router, useIsFocused } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { WalletBalanceCard } from "../components/WalletBalanceCard";
import { WalletExchangeDialog } from "../components/WalletExchangeDialog";
import { useManagementAccount } from "../hooks/use-companion-management";
import { useWalletBambooBalance } from "../hooks/use-wallet-bamboo-balance";
import { openWalletRecharge } from "../wallet-navigation";

export default function MyDiamondsScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id) ?? "";
  const cachedBalance = useAuthStore((state) => state.user?.starBalance);
  const account = useManagementAccount();
  const mockBalance = useMockGiftBalance(userId);
  const bambooBalance = useWalletBambooBalance();
  const [exchangeUserId, setExchangeUserId] = useState<string | null>(null);

  const balance = useQuery({
    queryKey: ["pay", "starBalance", token],
    queryFn: () => fetchStarBalance(token!),
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && Boolean(token) && focused,
    staleTime: 30_000,
  });
  const canExchange = PRIVATE_GIFT_MOCK_ENABLED && Boolean(userId);
  const closeExchange = () => setExchangeUserId(null);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="我的钱包" onBack={router.back} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
      {token && userId ? (
        <ScrollView contentContainerStyle={[styles.cards, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <WalletBalanceCard
            currency="diamond"
            balance={PRIVATE_GIFT_MOCK_ENABLED ? mockBalance : (balance.data ?? cachedBalance ?? null)}
            onDetails={() => router.push({ pathname: "/wallet-details", params: { currency: "diamond" } })}
            onAction={openWalletRecharge}
          />
          <WalletBalanceCard
            currency="bamboo"
            balance={bambooBalance}
            onDetails={() => {
              if (PRIVATE_GIFT_MOCK_ENABLED || account.enabled) {
                router.push({ pathname: "/wallet-details", params: { currency: "bamboo" } });
              } else {
                showToast(account.unavailable ?? "暂无竹子明细");
              }
            }}
            onAction={() => setExchangeUserId(userId)}
            actionDisabled={!canExchange}
          />
        </ScrollView>
      ) : (
        <EmptyState message="请先登录后查看钱包" />
      )}
      {canExchange && exchangeUserId === userId && typeof bambooBalance === "number" ? (
        <WalletExchangeDialog
          userId={userId}
          balance={bambooBalance}
          onClose={closeExchange}
          onSuccess={() => {
            closeExchange();
            showToast("兑换成功");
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
