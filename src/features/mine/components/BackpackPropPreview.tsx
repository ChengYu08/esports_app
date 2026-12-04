import { useAuthStore } from "@esports/auth";
import { Image, type ImageStyle } from "expo-image";
import { useState } from "react";
import { StyleSheet, Text, View, type StyleProp } from "react-native";
import { RNSvgaPlayer } from "rn-newarch-svga-player";
import { resolvePropMaterial } from "@/shared/prop-material";
import { UserBadges } from "@/shared/ui/UserBadges";

import { getPropTypeName, type BackpackItem } from "../backpack";
import { resolveBenefitIcon } from "./member-benefit-icons";
import { backpackColors, backpackSizes } from "./backpack-theme";

const defaultAvatar = require("../../../../assets/mine/mine-avatar.png");

type BackpackCoverImageProps = {
  uri: string;
  /** 封面不可用时用于回退的分类图标名 */
  fallbackName: string;
  style: StyleProp<ImageStyle>;
};

/** 道具封面：地址为空或加载失败时回退为分类图标（同 PC 端 failedUrl 兜底） */
export function BackpackCoverImage({ uri, fallbackName, style }: BackpackCoverImageProps) {
  const [failedUri, setFailedUri] = useState("");
  const showFallback = !uri || failedUri === uri;
  return (
    <Image
      source={showFallback ? resolveBenefitIcon(fallbackName) : { uri }}
      contentFit="contain"
      tintColor={showFallback ? backpackColors.textTertiary : undefined}
      onError={() => setFailedUri(uri)}
      style={style}
    />
  );
}

type BackpackSvgaAnimationProps = {
  uri: string;
  coverUrl: string;
  /** 动画加载失败时回退为静态封面 */
  fallbackName: string;
  style: StyleProp<ImageStyle>;
};

/** SVGA 动效播放：加载失败或播放出错时回落静态封面，不阻塞道具展示 */
export function BackpackSvgaAnimation({ uri, fallbackName, coverUrl, style }: BackpackSvgaAnimationProps) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <BackpackCoverImage uri={coverUrl} fallbackName={fallbackName} style={style} />;
  }
  return (
    <RNSvgaPlayer
      source={uri}
      autoPlay
      loops={0}
      onError={() => setFailed(true)}
      style={style}
    />
  );
}

type BackpackPropPreviewProps = {
  item: BackpackItem;
  /** card：背包卡片；sheet：佩戴弹窗（头像框叠在本人头像上、气泡叠示例文案） */
  kind: "card" | "sheet";
};

/** 道具封面预览 110×110，各类型在预览区内的尺寸与位置同设计稿 */
export function BackpackPropPreview({ item, kind }: BackpackPropPreviewProps) {
  const headImage = useAuthStore((state) => state.user?.headImage);
  const fallbackName = getPropTypeName(item.propType);
  // SVGA 动效优先播放；VAP 及无动效回落静态封面
  const svgaUri = resolvePropMaterial(item).svgaUrl;
  const animationStyle = kind === "sheet" ? styles.coverOverlay : styles.cover;

  if (item.propType === "BADGE") {
    return (
      <View style={styles.preview}>
        <UserBadges badges={[item]} height={backpackSizes.cover} square fallback={<BackpackCoverImage uri="" fallbackName="徽章" style={styles.cover} />} />
      </View>
    );
  }

  if (item.propType === "AVATAR_FRAME") {
    return (
      <View style={styles.preview}>
        {kind === "sheet" ? (
          // 弹窗里把头像框叠在本人头像上预览佩戴效果，没有头像时用默认头像
          <Image
            source={headImage ? { uri: headImage } : defaultAvatar}
            contentFit="cover"
            style={styles.avatar}
          />
        ) : null}
        {svgaUri ? (
          <BackpackSvgaAnimation uri={svgaUri} coverUrl={item.coverUrl} fallbackName={fallbackName} style={animationStyle} />
        ) : (
          <BackpackCoverImage
            uri={item.coverUrl}
            fallbackName={fallbackName}
            style={animationStyle}
          />
        )}
      </View>
    );
  }

  if (item.propType === "CHAT_BUBBLE") {
    return (
      <View style={styles.preview}>
        <View style={styles.bubble}>
          {svgaUri ? (
            <BackpackSvgaAnimation uri={svgaUri} coverUrl={item.coverUrl} fallbackName={fallbackName} style={StyleSheet.absoluteFill} />
          ) : (
            <BackpackCoverImage uri={item.coverUrl} fallbackName={fallbackName} style={StyleSheet.absoluteFill} />
          )}
          {kind === "sheet" ? <Text style={styles.bubbleText}>聊天框</Text> : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.preview}>
      {svgaUri ? (
        <BackpackSvgaAnimation uri={svgaUri} coverUrl={item.coverUrl} fallbackName={fallbackName} style={styles.cover} />
      ) : (
        <BackpackCoverImage uri={item.coverUrl} fallbackName={fallbackName} style={styles.cover} />
      )}
    </View>
  );
}

const { preview, cover, avatar, bubbleWidth, bubbleHeight } = backpackSizes;

const styles = StyleSheet.create({
  preview: {
    width: preview,
    height: preview,
    alignItems: "center",
    justifyContent: "center",
  },
  cover: { width: cover, height: cover },
  // 弹窗内头像 72×72 居中（设计稿 18.5, 18.82），头像框 96×96 叠在其上
  avatar: {
    position: "absolute",
    left: (preview - avatar) / 2,
    top: (preview - avatar) / 2,
    width: avatar,
    height: avatar,
    borderRadius: avatar / 2,
  },
  coverOverlay: {
    position: "absolute",
    left: (preview - cover) / 2,
    top: (preview - cover) / 2,
    width: cover,
    height: cover,
  },
  // 气泡封面 96×52 在预览区内居中（设计稿 top 29）
  bubble: { width: bubbleWidth, height: bubbleHeight },
  // 示例文案叠在气泡上：设计稿位于预览区 (23.5, 42.82)，换算到气泡内为 (16.5, 13.82)
  bubbleText: {
    position: "absolute",
    left: 23.5 - (preview - bubbleWidth) / 2,
    top: 42.82 - (preview - bubbleHeight) / 2,
    width: 48,
    height: 24,
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
  },
});
