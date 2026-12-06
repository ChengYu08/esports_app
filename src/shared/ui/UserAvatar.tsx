import { Image, type ImageProps, type ImageSource, type ImageStyle } from "expo-image";
import { useContext, useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";
import { VapPropPlayer } from "@/shared/ui/VapPropPlayer";
import { ListRowAnimationsEnabled } from "@/shared/ui/list-row-animations";
import { FadeInImage } from "@/shared/ui/FadeInImage";
import type { AvatarFrame } from "@/types/avatar";
import { resolvePropMaterial } from "@/shared/prop-material";
import { invalidatePropResource, usePropResource } from "@/shared/prop-resource-cache";

export type UserAvatarProps = {
  source?: ImageSource | string | number | null;
  /** 头像和组件的布局占位由调用方指定，单位为逻辑像素。 */
  size: number;
  /** 指定要展示的头像框，未传或为空时只展示头像。 */
  frame?: AvatarFrame | null;
  imageStyle?: StyleProp<ImageStyle>;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  fadeIn?: boolean;
  imageProps?: Pick<ImageProps, "placeholder" | "placeholderContentFit" | "recyclingKey" | "onError">;
  /** 头像框相对头像的缩放比例，不改变组件布局占位。 */
  frameScale?: number;
  /** 默认播放动效，传入 false 时优先展示静态封面。 */
  animated?: boolean;
};

/** 不读取用户或登录状态，适用于任意用户头像。 */
export function UserAvatar({ source, size, frame, imageStyle, style, imageProps, accessibilityLabel, fadeIn = false, frameScale = 4 / 3, animated = true }: UserAvatarProps) {
  const animationsEnabled = useContext(ListRowAnimationsEnabled);
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const [loadedAnimation, setLoadedAnimation] = useState<string | null>(null);
  const { svgaUrl, vapUrl } = resolvePropMaterial(frame);
  const animationUrl = vapUrl ?? svgaUrl;
  if (!animationsEnabled && loadedAnimation !== null) {
    setLoadedAnimation(null);
  }
  const useAnimation = animationsEnabled && (animated || !frame?.coverUrl) && Boolean(animationUrl);
  const animationSource = usePropResource(useAnimation ? svgaUrl : undefined) ?? vapUrl;
  const coverSource = usePropResource(frame?.coverUrl);
  const showAnimation = useAnimation && failedAnimation !== animationUrl;
  const showCover = (!showAnimation || !animationSource || loadedAnimation !== animationSource) && Boolean(frame?.coverUrl);
  const frameSize = size * frameScale;
  const offset = (size - frameSize) / 2;
  const frameStyle = { position: "absolute" as const, left: offset, top: offset, width: frameSize, height: frameSize };
  const AvatarImage = fadeIn ? FadeInImage : Image;

  return (
    <View style={[style, { width: size, height: size, overflow: "visible" }]}>
      <AvatarImage {...imageProps} source={source} contentFit="cover" cachePolicy="memory-disk" accessibilityLabel={accessibilityLabel} style={[{ width: size, height: size, borderRadius: size / 2 }, imageStyle]} />
      {showAnimation || showCover ? <View pointerEvents="none" style={frameStyle}>
        {showCover && coverSource ? <Image source={{ uri: coverSource }} contentFit="contain" onError={() => { if (frame?.coverUrl) { invalidatePropResource(frame.coverUrl).catch(() => {}); } }} style={{ width: frameSize, height: frameSize }} /> : null}
        {showAnimation && vapUrl ? (
          <VapPropPlayer source={vapUrl} onLoaded={() => setLoadedAnimation(vapUrl)} onError={() => setFailedAnimation(vapUrl)} style={StyleSheet.absoluteFill} />
        ) : showAnimation && animationUrl && animationSource ? (
          <RNSvgaPlayer
            key={animationUrl}
            source={animationSource}
            autoPlay
            clearsAfterStop={false}
            loops={0}
            onLoaded={() => setLoadedAnimation(animationSource)}
            onError={() => { invalidatePropResource(animationUrl).catch(() => {}); setFailedAnimation(animationUrl); }}
            style={[StyleSheet.absoluteFill, { width: frameSize, height: frameSize }]}
          />
        ) : null}
      </View> : null}
    </View>
  );
}
