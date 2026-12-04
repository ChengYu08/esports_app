import { Image, type ImageLoadEventData } from "expo-image";
import { useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import type { UserBadge } from "@/types/user-badge";
import { resolvePropMaterial } from "@/shared/prop-material";
import { RNSvgaPlayer } from "rn-newarch-svga-player";

type UserBadgesProps = {
  /** 用户已佩戴的徽章，按接口顺序展示，适用于本人和其他用户。 */
  badges?: readonly UserBadge[] | null;
  height?: number;
  style?: StyleProp<ViewStyle>;
  square?: boolean;
  animated?: boolean;
  fallback?: ReactNode;
};

function BadgeImage({ badge, height, square, animated, fallback }: { badge: UserBadge; height: number; square: boolean; animated: boolean; fallback?: ReactNode }) {
  const { coverUrl: uri, svgaUrl } = resolvePropMaterial(badge);
  const [ratio, setRatio] = useState(1);
  const [failed, setFailed] = useState(false);
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);

  function handleLoad(event: ImageLoadEventData) {
    const { width, height: sourceHeight } = event.source;
    if (Number.isFinite(width) && Number.isFinite(sourceHeight) && width > 0 && sourceHeight > 0) {
      setRatio(width / sourceHeight);
    }
  }

  const showAnimation = Boolean(animated && svgaUrl && failedAnimation !== svgaUrl);
  const width = square ? height : height * ratio;
  if (!showAnimation && (!uri || failed)) {
    return fallback ?? null;
  }
  if (!showAnimation && uri) {
    return <Image source={{ uri }} cachePolicy="memory-disk" contentFit="contain" onLoad={handleLoad} onError={() => setFailed(true)} style={{ width, height }} />;
  }
  return <View style={{ width, height }}>{uri && !failed ? <Image source={{ uri }} cachePolicy="memory-disk" contentFit="contain" onLoad={handleLoad} onError={() => setFailed(true)} style={[StyleSheet.absoluteFill, showAnimation && { opacity: 0 }]} /> : null}{showAnimation && svgaUrl ? <RNSvgaPlayer key={svgaUrl} source={svgaUrl} autoPlay loops={0} onError={() => setFailedAnimation(svgaUrl)} style={StyleSheet.absoluteFill} /> : null}</View>;
}

/** 展示最多四枚徽章；高度由调用方指定，宽度按图片比例自适应。 */
export function UserBadges({ badges, height = 14, style, square = false, animated = true, fallback }: UserBadgesProps) {
  const visible = (badges ?? []).filter((badge) => Boolean(resolvePropMaterial(badge).key) || Boolean(fallback)).slice(0, 4);
  if (!visible.length || !Number.isFinite(height) || height <= 0) {
    return null;
  }
  return (
    <View accessibilityLabel="用户徽章" style={[styles.row, style]}>
      {visible.map((badge, index) => <BadgeImage key={`${badge.propId ?? index}:${resolvePropMaterial(badge).key}`} badge={badge} height={height} square={square} animated={animated} fallback={fallback} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 2, overflow: "hidden", flexShrink: 1 },
});
