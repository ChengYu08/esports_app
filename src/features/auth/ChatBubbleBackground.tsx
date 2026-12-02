import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import type { AvatarFrame } from "@/types/avatar";
import { NineSliceChatBubbleBackground } from "@/shared/ui/NineSliceChatBubbleBackground";

/** 不占布局空间；加载失败时显示原有气泡背景。 */
export function useChatBubble(userId?: string | number | null, bubble?: AvatarFrame | null) {
  const isSelf = useAuthStore((state) => Boolean(state.accessToken && state.user && userId != null && String(state.user.id) === String(userId)));
  const ownBubble = useAuthStore((state) => state.user?.chatBubble);
  return (isSelf ? ownBubble : bubble)?.coverUrl?.trim();
}

export const chatBubblePadding = { paddingHorizontal: 22, paddingVertical: 10 };

export function ChatBubbleBackground({ userId, bubble, onLoaded, onLoadError }: { userId?: string | number | null; bubble?: AvatarFrame | null; onLoaded?: (uri: string) => void; onLoadError?: (uri: string) => void }) {
  const uri = useChatBubble(userId, bubble);
  const [failed, setFailed] = useState<string | null>(null);
  if (!uri || failed === uri) {
    return null;
  }
  return <Image pointerEvents="none" source={{ uri }} contentFit="fill" onLoad={() => onLoaded?.(uri)} onError={() => { setFailed(uri); onLoadError?.(uri); }} style={StyleSheet.absoluteFill} />;
}

export function ChatBubbleSurface({ userId, bubble, style, children, enabled = true, insetDecoration = false }: { userId?: string | number | null; bubble?: AvatarFrame | null; style?: StyleProp<ViewStyle>; children: ReactNode; enabled?: boolean; insetDecoration?: boolean }) {
  const bubbleUri = useChatBubble(userId, bubble);
  const uri = enabled ? bubbleUri : undefined;
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const surface = (
    <View style={[style, uri ? chatBubblePadding : undefined, uri && loadedUri === uri ? { backgroundColor: "transparent" } : undefined]}>
      {uri ? <NineSliceChatBubbleBackground key={uri} uri={uri} onLoaded={setLoadedUri} onLoadError={(failedUri) => setLoadedUri((current) => current === failedUri ? null : current)} /> : null}
      {children}
    </View>
  );
  if (uri && insetDecoration) {
    return <View style={{ paddingHorizontal: 10 }}>{surface}</View>;
  }
  return surface;
}
