import { useAuthStore } from "@esports/auth";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { env } from "@/core/config/env";
import { WEBVIEW_COMPAT_SCRIPT } from "@/shared/navigation/webview-compat-script";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { issueClubTransferAccess } from "../order-transfer.api";
import { CLUB_ADMIN_ZOOM_SCRIPT } from "../transfer-webview-zoom";

export default function TransferManageScreen() {
  const { orderId, orderNo } = useLocalSearchParams<{ orderId?: string; orderNo?: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const insets = useSafeAreaInsets();
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const adminBase = env.clubAdminUrlAndroid;

  useEffect(() => {
    const controller = new AbortController();
    if (!adminBase || !token || !userId || (!orderId && !orderNo)) {
      Promise.resolve().then(() => {
        if (!controller.signal.aborted) {
          setError(!adminBase ? "当前环境暂未提供俱乐部后台地址" : "无法获取登录信息或订单信息");
          setLoading(false);
        }
      });
      return () => controller.abort();
    }
    issueClubTransferAccess({ orderId, orderNo }, token, controller.signal).then((access) => {
      if (controller.signal.aborted || useAuthStore.getState().user?.id !== userId) return;
      const query = [`orderId=${encodeURIComponent(access.orderId)}`, orderNo ? `orderNo=${encodeURIComponent(orderNo)}` : "",
        "openTransfer=1", `orderTransferCode=${encodeURIComponent(access.code)}`].filter(Boolean).join("&");
      setUrl(`${adminBase}/#/club/order/list?${query}`);
    }).catch((failure) => {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "无法打开俱乐部后台，请重试");
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [adminBase, attempt, orderId, orderNo, token, userId]);

  const retry = useCallback(() => {
    setUrl(undefined);
    setError("");
    setLoading(true);
    setAttempt((value) => value + 1);
  }, []);
  return <View style={styles.screen}>
    <ScreenHeader title="俱乐部后台" onBack={() => router.back()} style={{ paddingTop: insets.top, height: insets.top + 44, paddingHorizontal: 12 }} />
    <View style={[styles.body, { marginBottom: insets.bottom }]}>
      {url && !error ? <WebView key={attempt} source={{ uri: url }} style={styles.web}
        javaScriptEnabled domStorageEnabled scalesPageToFit setBuiltInZoomControls setDisplayZoomControls={false}
        injectedJavaScriptBeforeContentLoaded={WEBVIEW_COMPAT_SCRIPT} injectedJavaScript={CLUB_ADMIN_ZOOM_SCRIPT}
        onShouldStartLoadWithRequest={(request) => request.url.startsWith(`${adminBase}/`) || request.url === adminBase}
        onNavigationStateChange={(state) => {
          if (state.url.includes("#/auth/login")) {
            setLoading(false);
            setError("后台访问已失效，请重新打开");
          }
        }}
        onLoadStart={() => setLoading(true)} onLoadEnd={() => setLoading(false)}
        onError={() => { setLoading(false); setError("页面加载失败，请重新打开"); }}
        onHttpError={() => { setLoading(false); setError("页面加载失败，请重新打开"); }} /> : null}
      {loading ? <View style={styles.center}><ActivityIndicator color="#FE1F4C" /></View> : null}
      {error ? <View style={styles.center}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={retry} style={styles.retry}><Text style={styles.retryText}>重新打开</Text></Pressable></View> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFF" }, body: { flex: 1 }, web: { flex: 1 },
  center: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "#FFF", alignItems: "center", justifyContent: "center", gap: 16, paddingHorizontal: 24 },
  error: { color: "#666", fontSize: 14, textAlign: "center" }, retry: { paddingHorizontal: 18, paddingVertical: 10 }, retryText: { color: "#FE1F4C", fontSize: 14 },
});
