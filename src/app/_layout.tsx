import { createSessionCheck } from "@/features/auth/session-monitor";
import { subscribeRongConnectionStatus } from "@/features/message/rongcloud-im";
import { handlePendingPushClick } from "@/features/message/push-click-handler";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { router, Stack, usePathname, useRootNavigationState } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { RootSiblingParent } from "react-native-root-siblings";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  setAuthExpiredHandler,
  setRealNameRequiredHandler,
} from "@/core/network/api-client";
import { queryClient } from "@/core/query/query-client";
import { useNetworkRecovery } from "@/core/query/use-network-recovery";
import { logger } from "@/core/logging/logger";
import { AppUpgradeHost } from "@/features/app-upgrade/AppUpgradeHost";
import AliFaceVerify from "../../modules/ali-face-verify";
import { toAuthUser } from "@/features/auth/client-auth-flow";
import { clientAuthApi } from "@/features/auth/client-auth.api";
import { refreshCurrentAvatarFrame } from "@/features/auth/avatar-frame-sync";
import {
  clearAuthSession,
  readAuthSession,
  saveAuthSession,
} from "@/features/auth/session-persistence";
import { clearActionCommandAccountState } from "@/features/message/action-command/action-command-handlers";
import { InAppNotificationBanner } from "@/features/message/components/InAppNotificationBanner";
import {
  messageStore,
  useMessageStore,
} from "@/features/message/message-store";
import { RongCommandHost } from "@/features/message/rong-command-dispatch/RongCommandHost";
import { TeenModeGate } from "@/features/mine/components/TeenModeGate";
import { prefetchMemberCard } from "@/features/mine/hooks/use-member-card";
import { NoGrabLobbyHost } from "@/features/match/components/NoGrabLobbyHost";
import { OrderNotifySyncHost } from "@/features/order/order-notify-sync";
import { PushyUpdateHost } from "@/features/ota/PushyUpdateHost";
import { PrivacyConsentGate } from "@/features/privacy/components/PrivacyConsentGate";
import { readPrivacyConsent } from "@/features/privacy/privacy-consent";
import { initializeDeviceHeaders } from "@/core/network/device-headers";
import { reportActivation } from "@/features/attribution/activation";
import ExpoAppToolkit from "../../modules/expo-app-toolkit";
import { checkOaidCertificateUpdate } from "@/features/oaid/oaid-certificate";
import { D_DIN_PRO_FONTS } from "@/shared/theme/typography";
import { VoiceRoomKickListener } from "@/features/voice-room/components/VoiceRoomKickListener";
import { VoiceRoomMiniPlayer } from "@/features/voice-room/components/VoiceRoomMiniPlayer";
import { ChannelWindowHost } from "@/features/channel/components/ChannelWindowHost";
import { ChannelMiniBar } from "@/features/channel/components/ChannelMiniBar";
import { VoiceRoomJoinedSyncHost } from "@/features/voice-room/use-sync-joined-voice-room";
import { checkVoiceDeviceRelease } from "@/features/voice-room/voice-room-device";
import { leaveVoiceChatRoom } from "@/features/voice-room/voice-room-rongcloud";
import { leaveVoiceRtc } from "@/features/voice-room/voice-room-rtc";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { ActionNoticeHost } from "@/shared/ui/action-notice";
import { AppConfirmHost } from "@/shared/ui/AppConfirmHost";
import { OrderAcceptanceHost } from "@/features/order/components/OrderAcceptanceHost";
import { AppToastHost } from "@/shared/ui/AppToastHost";

import { StartupSplash } from "@/shared/ui/StartupSplash";
import { TrackingHost } from "@/core/tracking/TrackingHost";

// 启动图由 AppTheme 的 windowBackground 全屏承载，无需再钉住/收起系统 splash。

// Android 13+ requires runtime POST_NOTIFICATIONS permission for vendor offline push.
function requestNotificationPermissionIfNeeded() {
  PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  ).catch(() => undefined);
}

const STARTUP_TIMEOUT_MS = 8000;
const SESSION_CHECK_INTERVAL_MS = 60_000;

function withStartupTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), STARTUP_TIMEOUT_MS);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export default function RootLayout() {
  const pathname = usePathname();
  const rootNavigationState = useRootNavigationState();
  const [fontsLoaded, fontError] = useFonts(D_DIN_PRO_FONTS);
  const [splashReady, setSplashReady] = useState(false);
  const finishSplash = useCallback(() => setSplashReady(true), []);
  const [sessionReady, setSessionReady] = useState(false);
  const [privacyReady, setPrivacyReady] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const authExpiryTask = useRef<Promise<void> | null>(null);
  const needsLoginRedirect = useRef(false);
  const lastInitToken = useRef<string | null>(null);
  const setSession = useAuthStore((state) => state.setSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const accessToken = useAuthStore((state) => state.accessToken);
  const initializeMessages = useMessageStore((state) => state.initialize);
  const resetMessages = useMessageStore((state) => state.reset);
  const messageConnectionState = useMessageStore((state) => state.connectionState);

  useEffect(() => {
    if (!accessToken || !privacyAccepted) {
      return;
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refreshCurrentAvatarFrame().catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, [accessToken, privacyAccepted]);

  useEffect(() => {
    // 全局「未进行实名认证」拦截：接口 info 精确命中时引导跳实名认证页
    return setRealNameRequiredHandler(() => {
      router.push("/real-name-verification");
    });
  }, []);

  useEffect(() => {
    return setAuthExpiredHandler(async (_error, requestToken) => {
      if (useAuthStore.getState().accessToken !== requestToken) return;
      if (authExpiryTask.current) {
        await authExpiryTask.current;
        return;
      }

      needsLoginRedirect.current = true;
      const task = (async () => {
        await clearAuthSession().catch(() => undefined);
        if (useAuthStore.getState().accessToken !== requestToken) {
          needsLoginRedirect.current = false;
          return;
        }
        clearSession();
        clearActionCommandAccountState();
        queryClient.clear();
      })();
      authExpiryTask.current = task;
      try {
        await task;
      } finally {
        if (authExpiryTask.current === task) authExpiryTask.current = null;
      }
    });
  }, [clearSession]);

  useEffect(() => {
    if (!needsLoginRedirect.current || !sessionReady || !splashReady || !privacyReady || !privacyAccepted || (!fontsLoaded && !fontError) || !rootNavigationState?.key || accessToken) {
      return;
    }
    needsLoginRedirect.current = false;
    router.replace("/login");
    showToast("登录状态已失效，请重新登录");
  }, [accessToken, sessionReady, splashReady, privacyReady, privacyAccepted, fontsLoaded, fontError, rootNavigationState?.key]);

  useEffect(() => {
    if (accessToken && privacyAccepted) {
      // Android 13+ requires runtime notification permission for vendor offline push.
      if (Platform.OS === "android" && Platform.Version >= 33) {
        requestNotificationPermissionIfNeeded();
      }
      // 防御：同 token 的 initialize 只触发一次，避免 initialize 内部 set 触发
      // React 重渲染 → effect 依赖浅比较失败 → 重复 initialize 形成抖动循环。
      if (lastInitToken.current === accessToken) return;
      lastInitToken.current = accessToken;
      void initializeMessages(accessToken);
    } else if (privacyReady) {
      lastInitToken.current = null;
      void resetMessages();
    }
  }, [
    accessToken,
    initializeMessages,
    privacyAccepted,
    privacyReady,
    resetMessages,
  ]);

  useEffect(() => {
    // 登录后预热「我的」页会员等级卡片数据：白银不展示卡片、其余等级
    // 进入页面时数据已就绪可直接渲染，避免等接口期间内容跳动。
    if (!accessToken || !privacyAccepted) {
      return;
    }
    void prefetchMemberCard();
  }, [accessToken, privacyAccepted]);

  useEffect(() => {
    if (!privacyAccepted || !privacyReady || !sessionReady || !splashReady || (!fontsLoaded && !fontError)) {
      return;
    }
    if (Platform.OS !== "android") {
      if (accessToken && messageConnectionState === "ready") {
        handlePendingPushClick().catch(() => undefined);
      }
      return;
    }
    const subscription = ExpoAppToolkit?.addListener("onRongPushClick", () => {
      handlePendingPushClick().catch(() => undefined);
    });
    handlePendingPushClick().catch(() => undefined);
    return () => subscription?.remove();
  }, [accessToken, privacyAccepted, privacyReady, sessionReady, splashReady, fontsLoaded, fontError, messageConnectionState]);

  useEffect(() => {
    if (accessToken) return;
    const { activeRoom, joiningRoom, clearActiveRoom } =
      useVoiceRoomSessionStore.getState();
    clearActiveRoom();
    if (!activeRoom && !joiningRoom) return;
    void leaveVoiceRtc();
    const chatroomIds = new Set([
      activeRoom?.rongChatroomId,
      joiningRoom?.rongChatroomId,
    ]);
    chatroomIds.forEach((chatroomId) => {
      if (chatroomId)
        void leaveVoiceChatRoom(chatroomId).catch(() => undefined);
    });
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) {
      return;
    }
    const check = createSessionCheck(async (token) => {
      const status = await clientAuthApi.checkSession(token);
      if (useAuthStore.getState().accessToken === token && status.voiceReleaseRequired) {
        await checkVoiceDeviceRelease(token, true);
      }
    }, () => useAuthStore.getState().accessToken);
    check().catch(() => undefined);
    const interval = setInterval(() => {
      if (AppState.currentState === "active") {
        check().catch(() => undefined);
      }
    }, SESSION_CHECK_INTERVAL_MS);
    const stop = subscribeRongConnectionStatus((signal) => {
      if (signal === "terminal") {
        check().catch(() => undefined);
      }
    });
    // 回前台时确认融云长连接：后台挂起/互踢断开后 SDK 未必自动恢复，
    // 以登录态为前提触发一次幂等重连（实际已连接时 initialize 会直接跳过）。
    // 先重置自动重连退避：后台待久了自动重连可能已耗尽，唤醒后要重新获得完整机会
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState !== "active") {
        return;
      }
      const token = useAuthStore.getState().accessToken;
      if (!token) {
        return;
      }
      check().then((valid) => {
        if (valid && useAuthStore.getState().accessToken === token) {
          // 先重置自动重连退避：后台待久了自动重连可能已耗尽，唤醒后要重新获得完整机会
          messageStore.getState().resetReconnectBackoff();
          messageStore.getState().initialize(token).catch(() => undefined);
        }
      }).catch(() => undefined);
    });
    return () => {
      clearInterval(interval);
      stop();
      subscription.remove();
    };
  }, [accessToken]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const hasPrivacyConsent = await withStartupTimeout(
        readPrivacyConsent(),
        false,
      );
      if (active) {
        setPrivacyAccepted(hasPrivacyConsent);
        setPrivacyReady(true);
      }
      if (!hasPrivacyConsent) {
        if (active) setSessionReady(true);
        return;
      }
      // 老版本用户仅在 JS 侧留有同意记录：补写原生标记并初始化推送 SDK（进程内幂等）
      ExpoAppToolkit?.markPrivacyConsentAccepted();
      initializeDeviceHeaders();
      reportActivation();
      void checkOaidCertificateUpdate();
      // 阿里云人脸认证 SDK 预热：合规要求须在同意隐私后初始化；失败不阻断启动
      if (Platform.OS === "android" || Platform.OS === "ios") {
        AliFaceVerify?.install()
          .then((ok) => {
            if (!ok) logger.warn("face_verify.install_failed", {});
          })
          .catch((error) => {
            logger.warn("face_verify.install_error", {
              message: error instanceof Error ? error.message : String(error),
            });
          });
      }
      const session = await withStartupTimeout(readAuthSession(), null);
      if (!session) {
        if (active) setSessionReady(true);
        return;
      }

      setSession(session);
      try {
        const profile = await withStartupTimeout(
          clientAuthApi.fetchCurrentUser(session.accessToken),
          null,
        );
        if (!profile) {
          if (active) setSessionReady(true);
          return;
        }
        const refreshedSession = {
          accessToken: session.accessToken,
          user: toAuthUser(
            profile,
            typeof session.user.phone === "string"
              ? session.user.phone
              : undefined,
          ),
        };
        await saveAuthSession(refreshedSession);
        if (active) setSession(refreshedSession);
      } catch {
        // Profile refresh is best-effort at startup; auth expiry is handled centrally by apiClient.
      } finally {
        if (active) setSessionReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [clearSession, setSession]);

  useEffect(
    () => () => {
      void messageStore.getState().reset();
    },
    [],
  );

  if ((!fontsLoaded && !fontError) || !splashReady || !sessionReady || !privacyReady) {
    return <StartupSplash onFinished={finishSplash} />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <KeyboardProvider>
            <RootSiblingParent>
              <AppToastHost />
              <StatusBar style="dark" />
              {privacyAccepted ? (
                <PushyUpdateHost>
                  {/* 网络监控、整包升级检查与热更新均在同意隐私后启动 */}
                  <NetworkRecovery />
                  <TrackingHost />
                  <AppUpgradeHost />
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      gestureEnabled: true,
                      animation: "fade",
                      animationMatchesGesture: false,
                      fullScreenGestureEnabled: false,
                    }}
                  >
                    <Stack.Screen
                      name="(tabs)"
                      options={{ headerShown: false }}
                    />
                    <Stack.Screen
                      name="image-preview"
                      dangerouslySingular
                      options={{ headerShown: false }}
                    />
                    <Stack.Screen name="basic-settings" />
                    <Stack.Screen name="account-settings" />
                    <Stack.Screen name="about" />
                  </Stack>
                  {/* 青少年模式启动门：开启且在服务端配置的锁定时段内整屏锁定，未开启按每日规则弹促销窗 */}
                  <TeenModeGate />
                </PushyUpdateHost>
              ) : (
                <PrivacyConsentGate
                  onAccepted={() => setPrivacyAccepted(true)}
                />
              )}
              <InAppNotificationBanner
                visible={!pathname.startsWith("/voice-room/")}
              />
              <ActionNoticeHost />
              <VoiceRoomMiniPlayer />
              <ChannelWindowHost />
              <ChannelMiniBar />
              <VoiceRoomJoinedSyncHost enabled={privacyAccepted} />
              <VoiceRoomKickListener />
              <RongCommandHost />
              <OrderNotifySyncHost />
              <NoGrabLobbyHost />
              <AppConfirmHost />
              <OrderAcceptanceHost />
            </RootSiblingParent>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

function NetworkRecovery() {
  useNetworkRecovery();
  return null;
}
