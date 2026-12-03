import { Image, type ImageProps, type ImageSource, type ImageStyle } from "expo-image";
import { useState } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";
import { FadeInImage } from "@/shared/ui/FadeInImage";
import type { AvatarFrame } from "@/types/avatar";
import { resolvePropMaterial } from "@/shared/prop-material";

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
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const { svgaUrl: animationUrl } = resolvePropMaterial(frame);
  const useAnimation = (animated || !frame?.coverUrl) && Boolean(animationUrl);
  const showAnimation = useAnimation && failedAnimation !== animationUrl;
  const showCover = !useAnimation && Boolean(frame?.coverUrl);
  const frameSize = size * frameScale;
  const offset = (size - frameSize) / 2;
  const frameStyle = { position: "absolute" as const, left: offset, top: offset, width: frameSize, height: frameSize };
  const AvatarImage = fadeIn ? FadeInImage : Image;

  return (
    <View style={[style, { width: size, height: size, overflow: "visible" }]}>
      <AvatarImage {...imageProps} source={source} contentFit="cover" cachePolicy="memory-disk" accessibilityLabel={accessibilityLabel} style={[{ width: size, height: size, borderRadius: size / 2 }, imageStyle]} />
      {showAnimation || showCover ? <View pointerEvents="none" style={frameStyle}>
        {showAnimation && animationUrl ? (
          <RNSvgaPlayer
            key={animationUrl}
            source={animationUrl}
            autoPlay
            loops={0}
            onError={() => setFailedAnimation(animationUrl)}
            style={{ width: frameSize, height: frameSize }}
          />
        ) : showCover && frame?.coverUrl ? (
          <Image source={{ uri: frame.coverUrl }} contentFit="contain" style={{ width: frameSize, height: frameSize }} />
        ) : null}
      </View> : null}
    </View>
  );
}
