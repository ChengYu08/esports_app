import { Image, type ImageLoadEventData } from "expo-image";
import { useContext, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import type { UserBadge } from "@/types/user-badge";
import { resolvePropMaterial } from "@/shared/prop-material";
import { invalidatePropResource, usePropResource } from "@/shared/prop-resource-cache";
import { VapPropPlayer } from "@/shared/ui/VapPropPlayer";
import { ListRowAnimationsEnabled } from "@/shared/ui/list-row-animations";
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
  const animationsEnabled = useContext(ListRowAnimationsEnabled);
  const { coverUrl: uri, svgaUrl, vapUrl } = resolvePropMaterial(badge);
  const coverSource = usePropResource(uri);
  const imageSource = useMemo(() => coverSource ? { uri: coverSource } : undefined, [coverSource]);
  const animationUrl = vapUrl ?? svgaUrl;
  const animationSource = usePropResource(animationsEnabled && animated ? svgaUrl : undefined) ?? vapUrl;
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const [loadedAnimation, setLoadedAnimation] = useState<string | null>(null);

  function handleLoad(event: ImageLoadEventData) {
    const { width, height: sourceHeight } = event.source;
    if (Number.isFinite(width) && Number.isFinite(sourceHeight) && width > 0 && sourceHeight > 0) {
      // Android 可能在视图改宽后重新解码，同一张封面只采纳第一次有效尺寸。
      setRatio((previous) => previous ?? width / sourceHeight);
    }
  }

  if (!animationsEnabled && loadedAnimation !== null) {
    setLoadedAnimation(null);
  }
  const hasAnimation = Boolean(animated && animationUrl && failedAnimation !== animationUrl);
  const showAnimation = animationsEnabled && hasAnimation;
  const playingAnimation = showAnimation && Boolean(animationSource) && loadedAnimation === animationSource;
  const failCover = () => { if (uri) { invalidatePropResource(uri).catch(() => {}); } setFailed(true); };
  const width = square ? height : height * (ratio ?? 1);
  const onCoverLoad = square || ratio !== null ? undefined : handleLoad;
  if (!hasAnimation && (!uri || failed)) {
    return fallback ?? null;
  }
  if (!hasAnimation && uri) {
    return imageSource ? <Image source={imageSource} cachePolicy="memory-disk" contentFit="contain" onLoad={onCoverLoad} onError={failCover} style={{ width, height }} /> : null;
  }
  return (
    <View style={{ width, height }}>
      {imageSource && !failed ? <Image
        source={imageSource}
        cachePolicy="memory-disk"
        contentFit="contain"
        onLoad={onCoverLoad}
        onError={failCover}
        style={[StyleSheet.absoluteFill, playingAnimation && { opacity: 0 }]}
      /> : null}
      {showAnimation && vapUrl ? <VapPropPlayer
        source={vapUrl}
        onLoaded={() => setLoadedAnimation(vapUrl)}
        onError={() => setFailedAnimation(vapUrl)}
        style={StyleSheet.absoluteFill}
      /> : showAnimation && svgaUrl && animationSource ? <RNSvgaPlayer
        key={svgaUrl}
        source={animationSource}
        autoPlay
        loops={0}
        onLoaded={() => setLoadedAnimation(animationSource)}
        onError={() => {
          invalidatePropResource(svgaUrl).catch(() => {});
          setFailedAnimation(svgaUrl);
        }}
        style={StyleSheet.absoluteFill}
      /> : null}
    </View>
  );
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
