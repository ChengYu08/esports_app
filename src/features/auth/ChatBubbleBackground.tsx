import { useAuthStore } from "@esports/auth";
import { Image, type ImageLoadEventData } from "expo-image";
import { useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";

import type { AvatarFrame } from "@/types/avatar";
import { NineSliceChatBubbleBackground } from "@/shared/ui/NineSliceChatBubbleBackground";
import { resolvePropMaterial } from "@/shared/prop-material";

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

export function ChatBubbleDecoration({ bubble, onLoaded, onLoadError }: { bubble: AvatarFrame; onLoaded: (uri: string) => void; onLoadError: (uri: string) => void }) {
  const { coverUrl: cover, svgaUrl: animation, key: resourceKey } = resolvePropMaterial(bubble);
  const key = resourceKey || "";
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState(0);
  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => current.width === width && current.height === height ? current : { width, height });
  };
  const handleCoverLoad = (event: ImageLoadEventData) => {
    const { width, height } = event.source;
    if (width > 0 && height > 0) {
      setRatio(width / height);
    }
  };
  if (animation && failedAnimation !== animation) {
    const scaleX = ratio > 0 && size.height > 0 ? Math.max(1, size.width / (size.height * ratio)) : 1;
    const scaleY = ratio > 0 && size.width > 0 ? Math.max(1, size.height * ratio / size.width) : 1;
    return <View pointerEvents="none" onLayout={handleLayout} style={[styles.decoration, styles.clip]}>
      {cover ? <Image source={{ uri: cover }} onLoad={handleCoverLoad} style={styles.measureImage} /> : null}
      <RNSvgaPlayer key={animation} source={animation} autoPlay loops={0} align="center" style={[StyleSheet.absoluteFill, { transform: [{ scaleX }, { scaleY }] }]} onLoaded={() => onLoaded(key)} onError={() => { setFailedAnimation(animation); onLoadError(key); }} />
    </View>;
  }
  if (!cover) {
    return null;
  }
  return <NineSliceChatBubbleBackground uri={cover} onLoaded={() => onLoaded(key)} onLoadError={() => onLoadError(key)} />;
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

export function ChatBubbleSurface({ userId, bubble, style, children, enabled = true, insetDecoration = false }: { userId?: string | number | null; bubble?: AvatarFrame | null; style?: StyleProp<ViewStyle>; children: ReactNode; enabled?: boolean; insetDecoration?: boolean }) {
  const resource = useChatBubbleResource(userId, bubble);
  const uri = enabled ? chatBubbleResourceKey(resource) : undefined;
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const surface = (
    <View style={[style, uri ? chatBubblePadding : undefined, uri && loadedUri === uri ? { backgroundColor: "transparent" } : undefined]}>
      {uri && resource ? <ChatBubbleDecoration key={uri} bubble={resource} onLoaded={setLoadedUri} onLoadError={(failedUri) => setLoadedUri((current) => current === failedUri ? null : current)} /> : null}
      {children}
    </View>
  );
  if (uri && insetDecoration) {
    return <View style={{ paddingHorizontal: 10 }}>{surface}</View>;
  }
  return surface;
}

const styles = StyleSheet.create({ decoration: { position: "absolute", top: -8, right: -10, bottom: -8, left: -10 }, clip: { overflow: "hidden" }, measureImage: { position: "absolute", width: 1, height: 1, opacity: 0 } });
