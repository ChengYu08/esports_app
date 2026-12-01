import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet } from "react-native";

import type { AvatarFrame } from "@/types/avatar";

/** 不占布局空间；加载失败时显示原有气泡背景。 */
export function ChatBubbleBackground({ userId, bubble }: { userId?: string | number | null; bubble?: AvatarFrame | null }) {
  const isSelf = useAuthStore((state) => Boolean(state.accessToken && state.user && userId != null && String(state.user.id) === String(userId)));
  const ownBubble = useAuthStore((state) => state.user?.chatBubble);
  const uri = (isSelf ? ownBubble : bubble)?.coverUrl?.trim();
  const [failed, setFailed] = useState<string | null>(null);
  if (!uri || failed === uri) {
    return null;
  }
  return <Image pointerEvents="none" source={{ uri }} contentFit="fill" onError={() => setFailed(uri)} style={StyleSheet.absoluteFill} />;
}
