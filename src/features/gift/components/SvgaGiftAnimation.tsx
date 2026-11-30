import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { discardSvgaDocument, getCachedSvgaDocument, loadSvgaDocument } from "../svga-gift-cache";

const PREPARE_TIMEOUT_MS = 10_000;
const FIRST_FRAME_TIMEOUT_MS = 5_000;
const PLAYBACK_TIMEOUT_MS = 30_000;

type Props = {
  url: string;
  playbackId?: string;
  active?: boolean;
  onStarted?: () => void;
  onFinished: () => void;
  onUnavailable: () => void;
};

export function SvgaGiftAnimation(props: Props) {
  return <SvgaGiftPlayer key={props.url} {...props} />;
}

function SvgaGiftPlayer({ url, playbackId = url, active = true, onStarted, onFinished, onUnavailable }: Props) {
  const [html, setHtml] = useState<string | undefined>(() => getCachedSvgaDocument(url));
  const source = useMemo(() => html ? { html } : undefined, [html]);
  const webview = useRef<WebView>(null);
  const ready = useRef(false);
  const unavailable = useRef(false);
  const playback = useRef<{ id: string; requested: boolean; started: boolean; settled: boolean; player?: WebView } | undefined>(undefined);
  const prepareTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const callbacks = useRef({ onStarted, onFinished, onUnavailable });
  useEffect(() => {
    callbacks.current = { onStarted, onFinished, onUnavailable };
  }, [onStarted, onFinished, onUnavailable]);
  const settle = useCallback((failed: boolean) => {
    const current = playback.current;
    if (!current || current.settled) {
      return;
    }
    const useFallback = failed && !current.started;
    current.settled = true;
    clearTimeout(timer.current);
    if (useFallback) {
      callbacks.current.onUnavailable();
    } else {
      callbacks.current.onFinished();
    }
  }, []);
  const fail = useCallback(() => {
    unavailable.current = true;
    clearTimeout(prepareTimer.current);
    settle(true);
  }, [settle]);
  const start = useCallback(() => {
    const current = playback.current;
    if (!ready.current || !current || current.requested || current.settled || !webview.current) {
      return;
    }
    clearTimeout(timer.current);
    current.requested = true;
    current.player = webview.current;
    timer.current = setTimeout(fail, FIRST_FRAME_TIMEOUT_MS);
    current.player.injectJavaScript(`window.__giftPlayback?.play(${JSON.stringify(current.id)}); true;`);
  }, [fail]);

  useEffect(() => {
    let mounted = true;
    loadSvgaDocument(url).then((document) => {
      if (mounted && !unavailable.current) {
        setHtml(document);
      }
    }).catch(() => {
      if (mounted) {
        fail();
      }
    });
    return () => {
      // 下载由预加载与播放共享；关闭当前舞台不能取消其他使用者的素材请求。
      mounted = false;
    };
  }, [fail, url]);

  useEffect(() => {
    if (!source || ready.current || unavailable.current) {
      return;
    }
    prepareTimer.current = setTimeout(fail, PREPARE_TIMEOUT_MS);
    return () => clearTimeout(prepareTimer.current);
  }, [fail, source]);

  useEffect(() => {
    // 空闲时保持解码后的 WebView，切换订单只发送播放命令，不重新解析大文件。
    const current: typeof playback.current = active ? { id: playbackId, requested: false, started: false, settled: false } : undefined;
    playback.current = current;
    if (active) {
      if (unavailable.current) {
        settle(true);
      } else {
        start();
      }
    }
    return () => {
      playback.current = undefined;
      clearTimeout(timer.current);
      current?.player?.injectJavaScript("window.__giftPlayback?.stop(); true;");
    };
  }, [active, playbackId, settle, start]);

  function handleMessage({ nativeEvent }: WebViewMessageEvent) {
    let message: { type?: string; id?: string };
    try {
      message = JSON.parse(nativeEvent.data);
    } catch {
      return;
    }
    if (message?.type === "ready" && !unavailable.current) {
      clearTimeout(prepareTimer.current);
      ready.current = true;
      start();
      return;
    }
    if (message?.type === "invalid") {
      discardSvgaDocument(url);
    }
    if (message?.type === "unavailable" || message?.type === "invalid") {
      fail();
      return;
    }
    const current = playback.current;
    // 已结束或已取消批次的晚到消息不能推进下一批礼物。
    if (!current || current.settled || message?.id !== current.id) {
      return;
    }
    if (message.type === "started" && !current.started) {
      clearTimeout(timer.current);
      current.started = true;
      timer.current = setTimeout(() => settle(false), PLAYBACK_TIMEOUT_MS);
      callbacks.current.onStarted?.();
    } else if (message.type === "finished") {
      settle(!current.started);
    }
  }

  if (!source) {
    return null;
  }
  return (
    <WebView
      ref={webview}
      source={source}
      style={styles.webview}
      containerStyle={StyleSheet.absoluteFill}
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={({ url }) => url === "about:blank"}
      scrollEnabled={false}
      mediaPlaybackRequiresUserAction={false}
      onMessage={handleMessage}
      onError={fail}
      onContentProcessDidTerminate={fail}
      onRenderProcessGone={fail}
    />
  );
}

const styles = StyleSheet.create({ webview: { backgroundColor: "transparent" } });
