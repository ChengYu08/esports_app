import { logger } from "@/core/logging/logger";
import { AppTabBar } from "@/shared/ui/AppTabBar";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { useAuthStore } from "@esports/auth";
import { router, Tabs, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { BackHandler, Platform } from "react-native";

import ExpoAppToolkit from "../../../modules/expo-app-toolkit";

export default function TabsLayout() {
  const [exitPromptVisible, setExitPromptVisible] = useState(false);
  const isAuthenticated = useAuthStore(
    (state) => Boolean(state.accessToken && state.user),
  );

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "android" && isAuthenticated) {
        ExpoAppToolkit?.clearAllNotifications?.().catch((error: unknown) => {
          logger.warn("清除应用通知失败", {
            error: error instanceof Error ? error.message : String(error),
          });
        });
      }
    }, [isAuthenticated]),
  );

  useEffect(() => {
    if (Platform.OS !== "android") return;

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (router.canGoBack()) return false;

        setExitPromptVisible(true);
        return true;
      },
    );
    return () => subscription.remove();
  }, []);

  return (
    <>
      <Tabs
        // Expo Router 57 在 detachInactiveScreens + fade 下快速切换可能卡住 activityState，导致内容白屏。
        detachInactiveScreens={false}
        initialRouteName="index"
        tabBar={(props) => <AppTabBar {...props} />}
        screenOptions={{ headerShown: false, animation: "none" }}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen
          name="ranking"
          options={{ title: "排行榜", href: null }}
        />
        <Tabs.Screen name="circle" />
        <Tabs.Protected guard={isAuthenticated}>
          <Tabs.Screen name="message" />
          <Tabs.Screen name="mine" />
        </Tabs.Protected>
      </Tabs>
      <AppPrompt
        visible={exitPromptVisible}
        title="退出应用"
        message="确定要退出应用吗？"
        cancelText="取消"
        confirmText="退出"
        onCancel={() => setExitPromptVisible(false)}
        onConfirm={() => {
          setExitPromptVisible(false);
          BackHandler.exitApp();
        }}
      />
    </>
  );
}
