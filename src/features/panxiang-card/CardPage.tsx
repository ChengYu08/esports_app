import { router } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

export function CardPage({
  title,
  children,
  backgroundColor = "#F6F7FA",
  headerBackgroundColor = "#FFFFFF",
}: {
  title: string;
  children: ReactNode;
  backgroundColor?: string;
  /** 导航栏背景，默认白；我的卡券页与 Figma 一致为 #F2F2F2 */
  headerBackgroundColor?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { backgroundColor }]}>
      <ScreenHeader
        title={title}
        onBack={router.back}
        backgroundColor={headerBackgroundColor}
        titleStyle={styles.title}
        style={{ paddingTop: insets.top, height: insets.top + 44, paddingHorizontal: 12 }}
      />
      <View style={[styles.body, { paddingBottom: insets.bottom }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1 },
  // Figma navbar/title：PingFang Medium 16 / 24，#0A0A0A
  title: {
    color: "#0A0A0A",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
  },
});
