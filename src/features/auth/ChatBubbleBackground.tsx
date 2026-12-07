import { useAuthStore } from "@esports/auth";
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";

import type { AvatarFrame } from "@/types/avatar";
import { NineSliceChatBubbleBackground } from "@/shared/ui/NineSliceChatBubbleBackground";
import { ListRowAnimationsEnabled } from "@/shared/ui/list-row-animations";
import { VapPropPlayer } from "@/shared/ui/VapPropPlayer";
import { resolvePropMaterial } from "@/shared/prop-material";
import { invalidatePropResource, usePropResource } from "@/shared/prop-resource-cache";
import { forgetPrefetchedBubbleImage, forgetPrefetchedBubbleSvga, getDecodedBubbleImage, getPrefetchedBubbleSvga, isPrefetchedBubbleImage } from "./chat-bubble-preload";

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
  const animationsEnabled = useContext(ListRowAnimationsEnabled);
  const { coverUrl: cover, svgaUrl, vapUrl, key: resourceKey } = resolvePropMaterial(bubble, { imageOptimization: {} });
  const animation = vapUrl ?? svgaUrl;
  const originalCover = resolvePropMaterial(bubble).coverUrl;
  const managedAnimation = usePropResource(animationsEnabled ? svgaUrl : undefined);
  const managedCover = usePropResource(cover);
  const key = resourceKey || "";
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const [failedCachedAnimation, setFailedCachedAnimation] = useState<string | null>(null);
  const [prefetchedAnimation] = useState(() => svgaUrl ? { url: svgaUrl, uri: getPrefetchedBubbleSvga(svgaUrl) } : undefined);
  const cachedAnimation = animation && prefetchedAnimation?.url === animation ? prefetchedAnimation.uri : undefined;
  const animationSource = vapUrl ?? (failedCachedAnimation === animation ? animation : managedAnimation || cachedAnimation);
  const [failedOptimizedCover, setFailedOptimizedCover] = useState<string | null>(null);
  const selectedCover = failedOptimizedCover === cover ? originalCover : cover;
  const originalSource = usePropResource(selectedCover !== cover ? originalCover : undefined);
  const displayedCover = selectedCover === cover ? managedCover : originalSource;
  const playingAnimation = animationsEnabled && Boolean(animation && animationSource && failedAnimation !== animation);
  const [opacity] = useState(() => new Animated.Value(0));
  // 动画就绪后封面淡出而非瞬间隐藏：SVGA 首帧渲染晚于 onLoaded 回调，硬切会闪一下
  const [coverOpacity] = useState(() => new Animated.Value(1));
  const shownResource = useRef<string | undefined>(undefined);
  const animationReady = useRef(false);
  const coverReady = useRef<string | undefined>(undefined);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      opacity.stopAnimation();
      coverOpacity.stopAnimation();
    };
  }, [coverOpacity, opacity]);
  useLayoutEffect(() => {
    if (animationsEnabled || !animationReady.current) {
      return;
    }
    animationReady.current = false;
    coverOpacity.stopAnimation();
    coverOpacity.setValue(1);
    opacity.stopAnimation();
    if (displayedCover && coverReady.current === displayedCover) {
      shownResource.current = selectedCover;
      opacity.setValue(1);
    } else {
      shownResource.current = undefined;
      opacity.setValue(0);
      onLoadError(key);
    }
  }, [animationsEnabled, coverOpacity, displayedCover, key, onLoadError, opacity, selectedCover]);
  const handleLoaded = (kind: "animation" | "cover") => {
    if (!mountedRef.current) {
      return;
    }
    if (kind === "cover" && animationReady.current) {
      coverReady.current = displayedCover;
      return;
    }
    if (kind === "cover") {
      coverReady.current = displayedCover;
    }
    if (kind === "animation" && !animationReady.current) {
      animationReady.current = true;
      Animated.timing(coverOpacity, { toValue: 0, duration: BUBBLE_FADE_DURATION, useNativeDriver: true }).start();
    }
    if (kind === "animation" && animation && failedCachedAnimation === animation && animationSource === animation) {
      invalidatePropResource(animation).catch(() => {});
    }
    const loadedResource = kind === "animation" ? animation : selectedCover;
    if (shownResource.current !== loadedResource) {
      const alreadyShown = Boolean(shownResource.current);
      shownResource.current = loadedResource;
      if (alreadyShown || (kind === "animation" ? Boolean(vapUrl || animationSource?.startsWith("file://")) : Boolean(displayedCover?.startsWith("file://")) || isPrefetchedBubbleImage(selectedCover))) {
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
  const handleAnimationError = () => {
    if (!mountedRef.current || !animation) {
      return;
    }
    animationReady.current = false;
    coverOpacity.stopAnimation();
    coverOpacity.setValue(1);
    if (svgaUrl) {
      forgetPrefetchedBubbleSvga(svgaUrl);
    }
    if (svgaUrl && animationSource?.startsWith("file://") && failedCachedAnimation !== svgaUrl) {
      setFailedCachedAnimation(svgaUrl);
    } else {
      setFailedAnimation(animation);
    }
    if (displayedCover && coverReady.current === displayedCover) {
      shownResource.current = selectedCover;
    } else {
      handleError();
    }
  };
  if (!displayedCover && !playingAnimation) {
    return null;
  }
  return <View pointerEvents="none" style={[styles.decoration, styles.clip]}><Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>{displayedCover ? <Animated.View style={[StyleSheet.absoluteFill, { opacity: coverOpacity }]}><NineSliceChatBubbleBackground key={displayedCover} fill uri={displayedCover} imageRef={getDecodedBubbleImage(selectedCover)} onLoaded={() => handleLoaded("cover")} onLoadError={() => {
    if (!mountedRef.current) {
      return;
    }
    coverReady.current = undefined;
    if (selectedCover) { forgetPrefetchedBubbleImage(selectedCover); invalidatePropResource(selectedCover).catch(() => {}); }
    if (selectedCover !== originalCover && cover && originalCover) {
      if (shownResource.current && !animationReady.current) {
        handleError();
      }
      setFailedOptimizedCover(cover);
    } else if (!playingAnimation) {
      handleError();
    }
  }} /></Animated.View> : null}
    {playingAnimation && vapUrl ? <VapPropPlayer source={vapUrl} mode="nineSlice" style={StyleSheet.absoluteFill} onLoaded={() => handleLoaded("animation")} onError={handleAnimationError} />
      : playingAnimation && animationSource ? <RNSvgaPlayer key={animationSource} source={animationSource} autoPlay loops={0} align="nineSlice" style={StyleSheet.absoluteFill} onLoaded={() => handleLoaded("animation")} onError={handleAnimationError} /> : null}
  </Animated.View></View>;
}

export function chatBubbleResourceKey(bubble?: AvatarFrame | null) {
  return resolvePropMaterial(bubble).key;
}

export function ChatBubbleBackground({ userId, bubble, onLoaded, onLoadError }: { userId?: string | number | null; bubble?: AvatarFrame | null; onLoaded?: (uri: string) => void; onLoadError?: (uri: string) => void }) {
  const uri = useChatBubble(userId, bubble);
  const optimizedUri = resolvePropMaterial({ coverUrl: uri }, { imageOptimization: {} }).coverUrl;
  const [failed, setFailed] = useState<string | null>(null);
  const [failedOptimized, setFailedOptimized] = useState<string | null>(null);
  const displayedUri = failedOptimized === optimizedUri ? uri : optimizedUri;
  const cachedUri = usePropResource(displayedUri);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  if (!uri || failed === uri || !cachedUri) {
    return null;
  }
  return <NineSliceChatBubbleBackground key={cachedUri} fill uri={cachedUri} imageRef={getDecodedBubbleImage(displayedUri)} onLoaded={() => {
    if (mounted.current) {
      onLoaded?.(uri);
    }
  }} onLoadError={() => {
    if (!mounted.current) {
      return;
    }
    if (displayedUri) { forgetPrefetchedBubbleImage(displayedUri); invalidatePropResource(displayedUri).catch(() => {}); }
    if (displayedUri !== uri && optimizedUri) {
      setFailedOptimized(optimizedUri);
    } else {
      setFailed(uri);
      onLoadError?.(uri);
    }
  }} />;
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
