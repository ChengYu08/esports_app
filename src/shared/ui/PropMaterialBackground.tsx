import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";
import { resolvePropMaterial, type PropMaterial } from "@/shared/prop-material";

export function PropMaterialBackground({ material, style, onLoaded, onError, nineSlice = false }: { material?: PropMaterial | null; style?: { borderRadius?: number }; onLoaded?: () => void; onError?: () => void; nineSlice?: boolean }) {
  const { coverUrl, svgaUrl } = resolvePropMaterial(material);
  const [failed, setFailed] = useState<string | null>(null);
  if (svgaUrl && failed !== svgaUrl) {
    return <RNSvgaPlayer pointerEvents="none" source={svgaUrl} autoPlay loops={0} align={nineSlice ? "nineSlice" : "center"} style={[StyleSheet.absoluteFill, style]} onLoaded={onLoaded} onError={() => { setFailed(svgaUrl); if (!coverUrl) { onError?.(); } }} />;
  }
  if (!coverUrl) {
    return null;
  }
  return <Image pointerEvents="none" source={{ uri: coverUrl }} contentFit="fill" style={[StyleSheet.absoluteFill, style]} onLoad={onLoaded} onError={onError} />;
}
