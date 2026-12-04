import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { ChatBubbleDecoration } from "@/features/auth/ChatBubbleBackground";
import { getCachedChatBubbleTheme } from "@/features/auth/chat-bubble-theme";
import { resolvePropMaterial } from "@/shared/prop-material";
import type { AvatarFrame } from "@/types/avatar";

const MAX_WAIT_MS = 8000;

/** 同时只预渲染一个素材，避免会话较多时同时解码大量 SVGA。 */
export function ChatBubbleThemePreloader({ bubbles }: { bubbles: (AvatarFrame | null | undefined)[] }) {
  const [finished, setFinished] = useState<Set<string>>(() => new Set());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const candidates = useMemo(() => {
    const unique = new Map<string, AvatarFrame>();
    for (const bubble of bubbles) {
      const { key, coverUrl, svgaUrl } = resolvePropMaterial(bubble, { imageOptimization: {} });
      if (bubble && key) {
        unique.set(`${key}:${svgaUrl || coverUrl}`, bubble);
      }
    }
    return [...unique.entries()];
  }, [bubbles]);
  const next = candidates.find(([key]) => !finished.has(key) && getCachedChatBubbleTheme(key, false) === undefined);
  const currentKey = next?.[0];
  const finish = (key: string) => {
    if (!mounted.current) {
      return;
    }
    setFinished((current) => {
      if (current.has(key)) {
        return current;
      }
      const updated = new Set(current);
      updated.add(key);
      return updated;
    });
  };
  useEffect(() => {
    if (!currentKey) {
      return;
    }
    const timer = setTimeout(() => finish(currentKey), MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [currentKey]);
  if (!next) {
    return null;
  }
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.preview}>
    <ChatBubbleDecoration key={currentKey} bubble={next[1]} onLoaded={() => {}} onLoadError={() => {
      const { svgaUrl, coverUrl } = resolvePropMaterial(next[1]);
      if (!svgaUrl || !coverUrl) {
        finish(next[0]);
      }
    }} onTheme={() => finish(next[0])} />
  </View>;
}

const styles = StyleSheet.create({ preview: { position: "absolute", left: 0, top: 0, width: 180, height: 80, opacity: 0.001 } });
