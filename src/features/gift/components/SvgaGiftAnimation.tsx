import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { discardSvgaDocument, getCachedSvgaDocument, loadSvgaDocument, prioritizeSvgaGift } from "../svga-gift-cache";
import type { SvgaGiftDocument } from "../svga-gift-source";
import { recordGiftPerformance } from "../gift-performance";

const PREPARE_TIMEOUT_MS = 10_000;
const FIRST_FRAME_TIMEOUT_MS = 5_000;
const PLAYBACK_TIMEOUT_MS = 30_000;

type Props = {
  url: string;
  playbackId?: string;
  active?: boolean;
  fillViewport?: boolean;
  edgeFadePercent?: number;
  horizontalEdgeFadePercent?: number;
  contentScale?: number;
  onStarted?: () => void;
  onFinished: () => void;
  onUnavailable: () => void;
};

export function SvgaGiftAnimation(props: Props) {
  return <SvgaGiftPlayer key={props.url} {...props} />;
}

function SvgaGiftPlayer({ url, playbackId = url, active = true, fillViewport = false, edgeFadePercent = 25, horizontalEdgeFadePercent = edgeFadePercent, contentScale = 1, onStarted, onFinished, onUnavailable }: Props) {
  const [document, setDocument] = useState<SvgaGiftDocument | undefined>(() => getCachedSvgaDocument(url));
  const source = useMemo(() => document?.uri ? { uri: document.uri }
    : document?.html !== undefined ? { html: document.html } : undefined, [document]);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const webview = useRef<WebView>(null);
  const ready = useRef(false);
  const presentation = useRef({ fillViewport, edgeFadePercent, horizontalEdgeFadePercent, contentScale });
  const unavailable = useRef(false);
  const playback = useRef<{ id: string; requested: boolean; started: boolean; settled: boolean; requestedAt: number; prewarmed: boolean; player?: WebView } | undefined>(undefined);
  const prepareStartedAt = useRef(0);
  const prepareTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const callbacks = useRef({ onStarted, onFinished, onUnavailable });
  const configurePresentation = useCallback(() => {
    webview.current?.injectJavaScript(`window.__giftPlayback?.setPresentation?.(${presentation.current.fillViewport}, ${presentation.current.edgeFadePercent}, ${presentation.current.horizontalEdgeFadePercent}, ${presentation.current.contentScale}); true;`);
  }, []);
  useEffect(() => {
    presentation.current = { fillViewport, edgeFadePercent, horizontalEdgeFadePercent, contentScale };
    if (ready.current) {
      // 仅调整布局，不重建已预热的 WebView，也不重置当前动画时钟。
      configurePresentation();
    }
  }, [configurePresentation, contentScale, edgeFadePercent, fillViewport, horizontalEdgeFadePercent]);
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
    ready.current = false;
    clearTimeout(prepareTimer.current);
    // 失败后释放位图与 WebView，不能在静态降级期间继续占用大素材内存。
    setDocument(undefined);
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
    const controller = new AbortController();
    loadSvgaDocument(url, { priority: "selected", signal: controller.signal }).then((document) => {
      if (mounted && !unavailable.current) {
        setDocument(document);
      }
    }).catch(() => {
      if (mounted) {
        fail();
      }
    });
    return () => {
      mounted = false;
      // 只撤销当前舞台的订阅；共享同一素材的其他使用者继续下载。
      controller.abort();
    };
  }, [attempt, fail, url]);

  useEffect(() => {
    if (active) {
      prioritizeSvgaGift(url);
    }
  }, [active, attempt, url]);

  useEffect(() => {
    if (!source || ready.current || unavailable.current) {
      return;
    }
    prepareTimer.current = setTimeout(fail, PREPARE_TIMEOUT_MS);
    prepareStartedAt.current = Date.now();
    return () => clearTimeout(prepareTimer.current);
  }, [attempt, fail, source]);

  useEffect(() => {
    // 空闲时保持解码后的 WebView，切换订单只发送播放命令，不重新解析大文件。
    const current: typeof playback.current = active ? {
      id: playbackId, requested: false, started: false, settled: false, requestedAt: Date.now(), prewarmed: ready.current,
    } : undefined;
    playback.current = current;
    if (active) {
      if (unavailable.current) {
        // 预热或上一单失败只影响那一次；正式赠送及新批次允许重新加载。
        unavailable.current = false;
        ready.current = false;
        setDocument(undefined);
        generation.current += 1;
        setAttempt(generation.current);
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
    if (attempt !== generation.current) {
      return;
    }
    let message: { type?: string; id?: string };
    try {
      message = JSON.parse(nativeEvent.data);
    } catch {
      return;
    }
    if (message?.type === "ready" && !unavailable.current) {
      recordGiftPerformance({ phase: "prepare", durationMs: Date.now() - prepareStartedAt.current });
      clearTimeout(prepareTimer.current);
      ready.current = true;
      configurePresentation();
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
      recordGiftPerformance({ phase: "first-frame", durationMs: Date.now() - current.requestedAt, prewarmed: current.prewarmed });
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
      key={attempt}
      ref={webview}
      source={source}
      style={styles.webview}
      containerStyle={StyleSheet.absoluteFill}
      originWhitelist={["*"]}
      allowingReadAccessToURL={document?.readAccessUrl}
      allowFileAccess={Boolean(document?.uri)}
      allowFileAccessFromFileURLs={Boolean(document?.uri)}
      allowUniversalAccessFromFileURLs={false}
      onShouldStartLoadWithRequest={({ url }) => url === "about:blank" || url === document?.uri}
      scrollEnabled={false}
      mediaPlaybackRequiresUserAction={false}
      onMessage={handleMessage}
      onError={() => { if (attempt === generation.current) { fail(); } }}
      onContentProcessDidTerminate={() => { if (attempt === generation.current) { fail(); } }}
      onRenderProcessGone={() => { if (attempt === generation.current) { fail(); } }}
    />
  );
}

const styles = StyleSheet.create({ webview: { backgroundColor: "transparent" } });
