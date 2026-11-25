import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { createSvgaGiftDocument } from "../svga-gift-document";

const LOAD_TIMEOUT_MS = 5000;
const PLAYBACK_TIMEOUT_MS = 30_000;

async function loadSvgaDocument(url: string, signal: AbortSignal) {
  if (!/^https?:\/\//i.test(url)) {
    throw new Error("无效的礼物动效资源地址");
  }
  // 通过原生网络下载素材，播放不依赖 CDN 的跨域配置。
  const response = await fetch(url, { signal, credentials: "omit" });
  if (!response.ok) {
    throw new Error("礼物动效下载失败");
  }
  const blob = await response.blob();
  try {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        const dataUrl = reader.result;
        if (typeof dataUrl === "string" && dataUrl.includes(";base64,")) {
          resolve(dataUrl.slice(dataUrl.indexOf(",") + 1));
        } else {
          reject(new Error("礼物动效资源读取失败"));
        }
      };
      reader.readAsDataURL(blob);
    });
    return createSvgaGiftDocument(base64);
  } finally {
    (blob as Blob & { close?: () => void }).close?.();
  }
}

export function SvgaGiftAnimation({ url, onFinished, onUnavailable }: {
  url: string;
  onFinished: () => void;
  onUnavailable: () => void;
}) {
  const [html, setHtml] = useState<string>();
  const state = useRef<"loading" | "playing" | "settled">("loading");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settle = useCallback((failed: boolean) => {
    if (state.current === "settled") {
      return;
    }
    const useFallback = failed && state.current === "loading";
    state.current = "settled";
    clearTimeout(timer.current);
    if (useFallback) {
      onUnavailable();
    } else {
      onFinished();
    }
  }, [onFinished, onUnavailable]);

  useEffect(() => {
    const controller = new AbortController();
    timer.current = setTimeout(() => settle(true), LOAD_TIMEOUT_MS);
    loadSvgaDocument(url, controller.signal).then((document) => {
      if (!controller.signal.aborted && state.current === "loading") {
        setHtml(document);
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        settle(true);
      }
    });
    return () => {
      controller.abort();
      clearTimeout(timer.current);
    };
  }, [settle, url]);

  function handleMessage({ nativeEvent }: WebViewMessageEvent) {
    if (nativeEvent.data === "started" && state.current === "loading") {
      clearTimeout(timer.current);
      state.current = "playing";
      timer.current = setTimeout(() => settle(false), PLAYBACK_TIMEOUT_MS);
    } else if (nativeEvent.data === "finished" || nativeEvent.data === "unavailable") {
      settle(nativeEvent.data === "unavailable");
    }
  }

  if (!html) {
    return null;
  }
  return (
    <WebView
      source={{ html }}
      style={styles.webview}
      containerStyle={StyleSheet.absoluteFill}
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={({ url }) => url === "about:blank"}
      scrollEnabled={false}
      onMessage={handleMessage}
      onError={() => settle(true)}
      onContentProcessDidTerminate={() => settle(true)}
      onRenderProcessGone={() => settle(true)}
    />
  );
}

const styles = StyleSheet.create({ webview: { backgroundColor: "transparent" } });
