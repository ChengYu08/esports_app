import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { VapPropPlayer } from "@/shared/ui/VapPropPlayer";
import { RNSvgaPlayer } from "rn-newarch-svga-player";
import { resolvePropMaterial, type PropMaterial } from "@/shared/prop-material";
import { invalidatePropResource, usePropResource } from "@/shared/prop-resource-cache";

export function PropMaterialBackground({ material, style, onLoaded, onError, nineSlice = false, fill = false }: { material?: PropMaterial | null; style?: { borderRadius?: number }; onLoaded?: () => void; onError?: () => void; nineSlice?: boolean; fill?: boolean }) {
  const { coverUrl, svgaUrl, vapUrl } = resolvePropMaterial(material);
  const animationUrl = vapUrl ?? svgaUrl;
  const cachedAnimation = usePropResource(svgaUrl) ?? vapUrl;
  const cachedCover = usePropResource(coverUrl);
  const [failed, setFailed] = useState<string | null>(null);
  const [loadedAnimation, setLoadedAnimation] = useState<string | null>(null);
  const showAnimation = Boolean(animationUrl && cachedAnimation && failed !== animationUrl);
  if (!cachedCover && !showAnimation) {
    return null;
  }
  return <>
    {cachedCover && (!showAnimation || loadedAnimation !== cachedAnimation) ? <Image pointerEvents="none" source={{ uri: cachedCover }} contentFit="fill" style={[StyleSheet.absoluteFill, style]} onLoad={onLoaded} onError={() => { if (coverUrl) { invalidatePropResource(coverUrl).catch(() => {}); } onError?.(); }} /> : null}
    {showAnimation && vapUrl ? <VapPropPlayer
      pointerEvents="none"
      source={vapUrl}
      mode={nineSlice ? "nineSlice" : fill ? "fill" : "fit"}
      style={[StyleSheet.absoluteFill, style]}
      onLoaded={() => { setLoadedAnimation(vapUrl); onLoaded?.(); }}
      onError={() => { setFailed(vapUrl); if (!coverUrl) { onError?.(); } }}
    /> : showAnimation && svgaUrl && cachedAnimation ? <RNSvgaPlayer pointerEvents="none" source={cachedAnimation} autoPlay loops={0} align={nineSlice ? "nineSlice" : fill ? "fill" : "center"} style={[StyleSheet.absoluteFill, style]} onLoaded={() => { setLoadedAnimation(cachedAnimation); onLoaded?.(); }} onError={() => { invalidatePropResource(svgaUrl).catch(() => {}); setFailed(svgaUrl); if (!coverUrl) { onError?.(); } }} /> : null}
  </>;
}
