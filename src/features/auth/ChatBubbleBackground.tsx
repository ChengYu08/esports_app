import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";

import type { AvatarFrame } from "@/types/avatar";
import { NineSliceChatBubbleBackground } from "@/shared/ui/NineSliceChatBubbleBackground";
import { resolvePropMaterial } from "@/shared/prop-material";
import { forgetPrefetchedBubbleSvga, getDecodedBubbleImage, getPrefetchedBubbleSvga, isPrefetchedBubbleImage } from "./chat-bubble-preload";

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
const BUBBLE_FADE_DURATION = 150;

export function ChatBubbleDecoration({ bubble, onLoaded, onLoadError }: { bubble: AvatarFrame; onLoaded: (uri: string) => void; onLoadError: (uri: string) => void }) {
  const { coverUrl: cover, svgaUrl: animation, key: resourceKey } = resolvePropMaterial(bubble, { imageOptimization: {} });
  const originalCover = resolvePropMaterial(bubble).coverUrl;
  const key = resourceKey || "";
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const [prefetchedAnimation] = useState(() => animation ? { url: animation, uri: getPrefetchedBubbleSvga(animation) } : undefined);
  const [failedCachedAnimation, setFailedCachedAnimation] = useState<string | null>(null);
  const cachedAnimation = animation && prefetchedAnimation?.url === animation && failedCachedAnimation !== animation ? prefetchedAnimation.uri : undefined;
  const animationSource = cachedAnimation || animation;
  const [failedOptimizedCover, setFailedOptimizedCover] = useState<string | null>(null);
  const displayedCover = failedOptimizedCover === cover ? originalCover : cover;
  const [opacity] = useState(() => new Animated.Value(0));
  const shownResource = useRef<string | undefined>(undefined);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      opacity.stopAnimation();
    };
  }, [opacity]);
  const handleLoaded = () => {
    if (!mountedRef.current) {
      return;
    }
    const loadedResource = animation && failedAnimation !== animation ? animation : displayedCover;
    if (shownResource.current !== loadedResource) {
      shownResource.current = loadedResource;
      if (animation && failedAnimation !== animation ? Boolean(cachedAnimation) : isPrefetchedBubbleImage(displayedCover)) {
        opacity.setValue(1);
      } else {
        opacity.setValue(0);
        Animated.timing(opacity, { toValue: 1, duration: BUBBLE_FADE_DURATION, useNativeDriver: true }).start();
      }
    }
    onLoaded(key);
  };
  const handleError = () => {
    if (!mountedRef.current) {
      return;
    }
    opacity.stopAnimation();
    opacity.setValue(0);
    shownResource.current = undefined;
    onLoadError(key);
  };
  if (animation && failedAnimation !== animation) {
    return <View pointerEvents="none" style={[styles.decoration, styles.clip]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
        <RNSvgaPlayer key={animationSource} source={animationSource!} autoPlay loops={0} align="nineSlice" style={StyleSheet.absoluteFill} onLoaded={handleLoaded} onError={() => {
          if (!mountedRef.current) {
            return;
          }
          if (cachedAnimation) {
            forgetPrefetchedBubbleSvga(animation);
            setFailedCachedAnimation(animation);
            if (shownResource.current) {
              handleError();
            }
          } else {
            setFailedAnimation(animation);
            handleError();
          }
        }} />
      </Animated.View>
    </View>;
  }
  if (!displayedCover) {
    return null;
  }
  return <View pointerEvents="none" style={[styles.decoration, styles.clip]}><Animated.View style={[StyleSheet.absoluteFill, { opacity }]}><NineSliceChatBubbleBackground key={displayedCover} fill uri={displayedCover} imageRef={getDecodedBubbleImage(displayedCover)} onLoaded={handleLoaded} onLoadError={() => {
    if (!mountedRef.current) {
      return;
    }
    if (displayedCover !== originalCover && cover && originalCover) {
      if (shownResource.current) {
        handleError();
      }
      setFailedOptimizedCover(cover);
    } else {
      handleError();
    }
  }} /></Animated.View></View>;
}

export function chatBubbleResourceKey(bubble?: AvatarFrame | null) {
  return resolvePropMaterial(bubble).key;
}

export function ChatBubbleBackground({ userId, bubble, onLoaded, onLoadError }: { userId?: string | number | null; bubble?: AvatarFrame | null; onLoaded?: (uri: string) => void; onLoadError?: (uri: string) => void }) {
  const uri = useChatBubble(userId, bubble);
  const optimizedUri = resolvePropMaterial({ coverUrl: uri }, { imageOptimization: {} }).coverUrl;
  const [failed, setFailed] = useState<string | null>(null);
  const [failedOptimized, setFailedOptimized] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  if (!uri || failed === uri) {
    return null;
  }
  const displayedUri = failedOptimized === optimizedUri ? uri : optimizedUri;
  return <Image pointerEvents="none" source={getDecodedBubbleImage(displayedUri) ?? { uri: displayedUri }} contentFit="fill" transition={BUBBLE_FADE_DURATION} onLoad={() => {
    if (mounted.current) {
      onLoaded?.(uri);
    }
  }} onError={() => {
    if (!mounted.current) {
      return;
    }
    if (displayedUri !== uri && optimizedUri) {
      setFailedOptimized(optimizedUri);
    } else {
      setFailed(uri);
      onLoadError?.(uri);
    }
  }} style={StyleSheet.absoluteFill} />;
}

export function ChatBubbleSurface({ userId, bubble, style, children, enabled = true, insetDecoration = false }: { userId?: string | number | null; bubble?: AvatarFrame | null; style?: StyleProp<ViewStyle>; children: ReactNode | ((color?: string) => ReactNode); enabled?: boolean; insetDecoration?: boolean }) {
  const resource = useChatBubbleResource(userId, bubble);
  const uri = enabled ? chatBubbleResourceKey(resource) : undefined;
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const color = uri && loadedUri === uri ? resource?.fontColor?.trim() || undefined : undefined;
  const surface = (
    <View style={[style, uri ? chatBubblePadding : undefined, uri && loadedUri === uri ? { backgroundColor: "transparent" } : undefined]}>
      {uri && resource ? <ChatBubbleDecoration key={uri} bubble={resource} onLoaded={setLoadedUri} onLoadError={(failedUri) => { setLoadedUri((current) => current === failedUri ? null : current); }} /> : null}
      {typeof children === "function" ? children(color) : children}
    </View>
  );
  if (uri && insetDecoration) {
    return <View style={{ paddingHorizontal: 10 }}>{surface}</View>;
  }
  return surface;
}

const styles = StyleSheet.create({ decoration: { position: "absolute", top: -8, right: -10, bottom: -8, left: -10 }, clip: { overflow: "hidden" } });
