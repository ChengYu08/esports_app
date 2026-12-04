import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";

import type { AvatarFrame } from "@/types/avatar";
import { NineSliceChatBubbleBackground } from "@/shared/ui/NineSliceChatBubbleBackground";
import { resolvePropMaterial } from "@/shared/prop-material";
import { sampleChatBubbleTheme } from "./chat-bubble-theme";

/** 不占布局空间；加载失败时显示原有气泡背景。 */
export function useChatBubbleResource(userId?: string | number | null, bubble?: AvatarFrame | null) {
  const isSelf = useAuthStore((state) => Boolean(state.accessToken && state.user && userId != null && String(state.user.id) === String(userId)));
  const ownBubble = useAuthStore((state) => state.user?.chatBubble);
  return isSelf ? ownBubble : bubble;
}

export function useChatBubble(userId?: string | number | null, bubble?: AvatarFrame | null) {
  return useChatBubbleResource(userId, bubble)?.coverUrl?.trim();
}

export const chatBubblePadding = { paddingHorizontal: 22, paddingVertical: 10 };

export function ChatBubbleDecoration({ bubble, onLoaded, onLoadError, onTheme, backgroundDark = false }: { bubble: AvatarFrame; onLoaded: (uri: string) => void; onLoadError: (uri: string) => void; onTheme?: (uri: string, dark: boolean) => void; backgroundDark?: boolean }) {
  const { coverUrl: cover, svgaUrl: animation, key: resourceKey } = resolvePropMaterial(bubble);
  const key = resourceKey || "";
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const viewRef = useRef<View>(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sampleVersion = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);
  const handleLoaded = () => {
    onLoaded(key);
    if (!onTheme) {
      return;
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    const version = ++sampleVersion.current;
    // 等待 SVGA 首帧和九宫格布局完成后采样，不读取封面代替实际动画。
    timerRef.current = setTimeout(() => {
      if (!viewRef.current || sizeRef.current.width <= 0 || sizeRef.current.height <= 0) {
        return;
      }
      sampleChatBubbleTheme(viewRef.current, `${key}:${animation && failedAnimation !== animation ? animation : cover}`, backgroundDark, sizeRef.current).then((dark) => {
        if (mountedRef.current && sampleVersion.current === version) {
          onTheme(key, dark);
        }
      }).catch(() => {});
    }, 350);
  };
  const handleError = () => {
    sampleVersion.current += 1;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    onLoadError(key);
  };
  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    sizeRef.current = { width, height };
  };
  if (animation && failedAnimation !== animation) {
    return <View ref={viewRef} onLayout={handleLayout} collapsable={false} pointerEvents="none" style={[styles.decoration, styles.clip]}>
      <RNSvgaPlayer key={animation} source={animation} autoPlay loops={0} align="nineSlice" style={StyleSheet.absoluteFill} onLoaded={handleLoaded} onError={() => { setFailedAnimation(animation); handleError(); }} />
    </View>;
  }
  if (!cover) {
    return null;
  }
  return <View ref={viewRef} onLayout={handleLayout} collapsable={false} pointerEvents="none" style={[styles.decoration, styles.clip]}><NineSliceChatBubbleBackground fill uri={cover} onLoaded={handleLoaded} onLoadError={handleError} /></View>;
}

export function chatBubbleResourceKey(bubble?: AvatarFrame | null) {
  return resolvePropMaterial(bubble).key;
}

export function ChatBubbleBackground({ userId, bubble, onLoaded, onLoadError }: { userId?: string | number | null; bubble?: AvatarFrame | null; onLoaded?: (uri: string) => void; onLoadError?: (uri: string) => void }) {
  const uri = useChatBubble(userId, bubble);
  const [failed, setFailed] = useState<string | null>(null);
  if (!uri || failed === uri) {
    return null;
  }
  return <Image pointerEvents="none" source={{ uri }} contentFit="fill" onLoad={() => onLoaded?.(uri)} onError={() => { setFailed(uri); onLoadError?.(uri); }} style={StyleSheet.absoluteFill} />;
}

export function ChatBubbleSurface({ userId, bubble, style, children, enabled = true, insetDecoration = false, backgroundDark = false }: { userId?: string | number | null; bubble?: AvatarFrame | null; style?: StyleProp<ViewStyle>; children: ReactNode | ((color?: string) => ReactNode); enabled?: boolean; insetDecoration?: boolean; backgroundDark?: boolean }) {
  const resource = useChatBubbleResource(userId, bubble);
  const uri = enabled ? chatBubbleResourceKey(resource) : undefined;
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [theme, setTheme] = useState<{ uri: string; dark: boolean } | null>(null);
  const color = uri && loadedUri === uri && theme?.uri === uri ? (theme.dark ? "#FFFFFF" : "#0A0A0A") : undefined;
  const surface = (
    <View style={[style, uri ? chatBubblePadding : undefined, uri && loadedUri === uri ? { backgroundColor: "transparent" } : undefined]}>
      {uri && resource ? <ChatBubbleDecoration key={uri} bubble={resource} backgroundDark={backgroundDark} onTheme={typeof children === "function" ? (themeUri, dark) => setTheme({ uri: themeUri, dark }) : undefined} onLoaded={setLoadedUri} onLoadError={(failedUri) => { setLoadedUri((current) => current === failedUri ? null : current); setTheme((current) => current?.uri === failedUri ? null : current); }} /> : null}
      {typeof children === "function" ? children(color) : children}
    </View>
  );
  if (uri && insetDecoration) {
    return <View style={{ paddingHorizontal: 10 }}>{surface}</View>;
  }
  return surface;
}

const styles = StyleSheet.create({ decoration: { position: "absolute", top: -8, right: -10, bottom: -8, left: -10 }, clip: { overflow: "hidden" } });
