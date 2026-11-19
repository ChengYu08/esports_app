import { useAuthStore } from "@esports/auth";
import { router } from "expo-router";
import { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/shared/theme/tokens";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { MOCK_RECHARGE_AMOUNT, rechargeMockGiftBalance, useMockGiftBalance } from "../gift.mock";

export function MockGiftRechargeScreen() {
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((state) => state.user?.id);
  const balance = useMockGiftBalance(userId ?? "");
  const recharged = useRef(false);

  function recharge() {
    if (!userId || recharged.current) {
      return;
    }
    recharged.current = true;
    rechargeMockGiftBalance(userId);
    router.back();
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="模拟充值" onBack={router.back} />
      <View style={styles.content}>
        <Text style={styles.balance}>当前余额 {balance} 钻石</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`模拟充值 ${MOCK_RECHARGE_AMOUNT} 钻石`}
          disabled={!userId}
          onPress={recharge}
          style={styles.recharge}
        >
          <Text style={styles.rechargeText}>模拟充值 {MOCK_RECHARGE_AMOUNT} 钻石</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 24, gap: 16 },
  balance: { color: colors.text, fontSize: 16 },
  recharge: { alignItems: "center", borderRadius: 22, padding: 12, backgroundColor: colors.brand },
  rechargeText: { color: colors.surface, fontSize: 16, fontWeight: "500" },
});
