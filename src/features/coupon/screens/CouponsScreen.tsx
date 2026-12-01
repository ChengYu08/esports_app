import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CouponsListPanel } from "@/features/coupon/components/CouponsListPanel";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

/** 独立优惠券页（现由 /coupons 重定向至合并页；保留便于本地/测试直达） */
export default function CouponsScreen() {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="优惠券"
        onBack={() => router.back()}
        backgroundColor="#FFFFFF"
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />
      <CouponsListPanel />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F2F2F2",
  },
});
