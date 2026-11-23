import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CourtHomeScreen } from "@/features/court/screens/CourtHomeScreen";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showToast, toastDurations } from "@/shared/ui/app-toast";

export default function CourtScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { reviewerApplied, ticketSubmitted } = useLocalSearchParams<{
    reviewerApplied?: string;
    ticketSubmitted?: string;
  }>();
  const [entry, setEntry] = useState(0);
  const [initialPage, setInitialPage] = useState<"court" | "ticket">("court");

  useFocusEffect(
    useCallback(() => {
      if (reviewerApplied !== "1" && ticketSubmitted !== "1") {
        return;
      }
      const timer = setTimeout(() => {
        setInitialPage(ticketSubmitted === "1" ? "ticket" : "court");
        setEntry((current) => current + 1);
        router.setParams({
          reviewerApplied: undefined,
          ticketSubmitted: undefined,
        });
        showToast(
          ticketSubmitted === "1"
            ? "提交成功"
            : "申请成功，请等待平台通知审核结果",
          { duration: toastDurations.LONG },
        );
      }, 0);
      return () => clearTimeout(timer);
    }, [reviewerApplied, ticketSubmitted]),
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="小法庭"
        onBack={() => router.back()}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />
      <CourtHomeScreen
        key={entry}
        active={focused}
        bottomInset={insets.bottom}
        initialPage={initialPage}
      />
      <StatusBar style="dark" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
});
