import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import { apiAxios } from "@/core/network/axios-instance";

const codes = new Set(["user_server", "user_privacy", "user_recharge", "user_cancellation", "community_agreement", "member_grade_rules"]);

export function getProtocolCode(url: string): string | null {
  try {
    const parsed = new URL(url);
    const code = parsed.searchParams.get("code");
    return parsed.pathname.replace(/\/$/, "") === "/public/protocols" && code && codes.has(code) ? code : null;
  } catch {
    return null;
  }
}

function protocolHtml(content: string): string {
  return `<!doctype html><html lang="zh-CN"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline';"><style>body{margin:0;padding:20px 16px 40px;color:#222;font:16px/1.8 -apple-system,BlinkMacSystemFont,sans-serif;overflow-wrap:anywhere} img{max-width:100%;height:auto} table{max-width:100%;display:block;overflow-x:auto} p{margin:0 0 1em}</style></head><body>${content}</body></html>`;
}

export function ProtocolWebView({ code }: { code: string }) {
  const [content, setContent] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiAxios.post<{ code: string; data?: { content?: string } }>("/client/v1/protocol/public/detail", { code }, {
      signal: controller.signal,
      headers: { "Cache-Control": "no-store, no-cache", Pragma: "no-cache", PZPlatform: null },
    }).then(({ data }) => {
      if (data.code !== "SUCCESS" || !data.data?.content?.trim()) {
        throw new Error("协议暂不可用");
      }
      setContent(data.data.content);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setError(true);
      }
    });
    return () => controller.abort();
  }, [attempt, code]);

  if (error) {
    return <View style={styles.state}><Text>协议加载失败，请稍后重试</Text><Pressable accessibilityRole="button" onPress={() => { setContent(null); setError(false); setAttempt((value) => value + 1); }}><Text style={styles.retry}>重新加载</Text></Pressable></View>;
  }
  if (content === null) {
    return <View style={styles.state}><ActivityIndicator color="#FE1F4C" /></View>;
  }
  return <WebView source={{ html: protocolHtml(content) }} style={styles.webView} javaScriptEnabled={false} cacheEnabled={false} cacheMode="LOAD_NO_CACHE" onShouldStartLoadWithRequest={(request) => request.url === "about:blank"} />;
}

const styles = StyleSheet.create({
  state: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#FFFFFF" },
  retry: { color: "#FE1F4C" },
  webView: { flex: 1, backgroundColor: "#FFFFFF" },
});
