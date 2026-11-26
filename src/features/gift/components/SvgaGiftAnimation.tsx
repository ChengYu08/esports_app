import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { getCachedSvgaDocument, loadSvgaDocument } from "../svga-gift-cache";

const LOAD_TIMEOUT_MS = 5000;
const PLAYBACK_TIMEOUT_MS = 30_000;

type Props = {
  url: string;
  onStarted?: () => void;
  onFinished: () => void;
  onUnavailable: () => void;
};

export function SvgaGiftAnimation(props: Props) {
  return <SvgaGiftPlayer key={props.url} {...props} />;
}

function SvgaGiftPlayer({ url, onStarted, onFinished, onUnavailable }: Props) {
  const [html, setHtml] = useState<string | undefined>(() => getCachedSvgaDocument(url));
  const source = useMemo(() => html ? { html } : undefined, [html]);
  const state = useRef<"loading" | "playing" | "settled">("loading");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const callbacks = useRef({ onStarted, onFinished, onUnavailable });
  useEffect(() => {
    callbacks.current = { onStarted, onFinished, onUnavailable };
  }, [onStarted, onFinished, onUnavailable]);
  const settle = useCallback((failed: boolean) => {
    if (state.current === "settled") {
      return;
    }
    const useFallback = failed && state.current === "loading";
    state.current = "settled";
    clearTimeout(timer.current);
    if (useFallback) {
      callbacks.current.onUnavailable();
    } else {
      callbacks.current.onFinished();
    }
  }, []);

  useEffect(() => {
    let active = true;
    timer.current = setTimeout(() => settle(true), LOAD_TIMEOUT_MS);
    loadSvgaDocument(url).then((document) => {
      if (active && state.current === "loading") {
        setHtml(document);
      }
    }).catch(() => {
      if (active) {
        settle(true);
      }
    });
    return () => {
      // 下载由预加载与播放共享；关闭当前舞台不能取消其他使用者的素材请求。
      active = false;
      clearTimeout(timer.current);
    };
  }, [settle, url]);

  function handleMessage({ nativeEvent }: WebViewMessageEvent) {
    if (nativeEvent.data === "started" && state.current === "loading") {
      clearTimeout(timer.current);
      state.current = "playing";
      timer.current = setTimeout(() => settle(false), PLAYBACK_TIMEOUT_MS);
      callbacks.current.onStarted?.();
    } else if (nativeEvent.data === "finished" || nativeEvent.data === "unavailable") {
      settle(nativeEvent.data === "unavailable");
    }
  }

  if (!source) {
    return null;
  }
  return (
    <WebView
      source={source}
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
