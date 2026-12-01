import type { AvatarFrame } from "@esports/auth";
import { Image, type ImageSource } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";

type UserAvatarProps = {
  source: ImageSource | number;
  /** 头像和组件的布局占位由调用方指定，单位为逻辑像素。 */
  size: number;
  frame?: AvatarFrame | null;
  /** 头像框相对头像的缩放比例，不改变组件布局占位。 */
  frameScale?: number;
  /** 列表场景默认展示静态封面，按需开启动效。 */
  animated?: boolean;
};

export function UserAvatar({ source, size, frame, frameScale = 4 / 3, animated = false }: UserAvatarProps) {
  const [failedAnimation, setFailedAnimation] = useState<string | null>(null);
  const animationUrl = frame?.animationType === "SVGA" ? frame.animationUrl : null;
  const showAnimation = animated && Boolean(animationUrl) && failedAnimation !== animationUrl;
  const frameSize = size * frameScale;
  const offset = (size - frameSize) / 2;
  const frameStyle = { position: "absolute" as const, left: offset, top: offset, width: frameSize, height: frameSize };

  return (
    <View style={{ width: size, height: size, overflow: "visible" }}>
      <Image source={source} contentFit="cover" style={{ width: size, height: size, borderRadius: size / 2 }} />
      <View pointerEvents="none" style={frameStyle}>
        {showAnimation && animationUrl ? (
          <RNSvgaPlayer
            key={animationUrl}
            source={animationUrl}
            autoPlay
            loops={0}
            onError={() => setFailedAnimation(animationUrl)}
            style={{ width: frameSize, height: frameSize }}
          />
        ) : frame?.coverUrl ? (
          <Image source={{ uri: frame.coverUrl }} contentFit="contain" style={{ width: frameSize, height: frameSize }} />
        ) : null}
      </View>
    </View>
  );
}
