import { useAuthStore } from "@esports/auth";
import { Image, type ImageStyle } from "expo-image";
import { useState } from "react";
import { StyleSheet, Text, View, type StyleProp } from "react-native";
import { VapPropPlayer } from "@/shared/ui/VapPropPlayer";
import { RNSvgaPlayer } from "rn-newarch-svga-player";
import { optimizePropImage, resolvePropMaterial } from "@/shared/prop-material";
import { invalidatePropResource, usePropResource } from "@/shared/prop-resource-cache";

import { getPropTypeName, type BackpackItem } from "../backpack";
import { resolveBenefitIcon } from "./member-benefit-icons";
import { backpackColors, backpackSizes } from "./backpack-theme";

const defaultAvatar = require("../../../../assets/mine/mine-avatar.png");

type BackpackCoverImageProps = {
  uri: string;
  /** 封面不可用时用于回退的分类图标名 */
  fallbackName: string;
  style: StyleProp<ImageStyle>;
  avatar?: boolean;
};

/** 道具封面加载时显示提示，压缩地址失败后尝试原图。 */
export function BackpackCoverImage({ uri, fallbackName, style, avatar = false }: BackpackCoverImageProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [originalUri, setOriginalUri] = useState("");
  const [failedUri, setFailedUri] = useState("");
  const [loadedUri, setLoadedUri] = useState("");
  const showFallback = !uri || failedUri === uri;
  const sourceUri = size.width && size.height ? (originalUri === uri ? uri : optimizePropImage(uri, { kind: "backpack", width: size.width, height: size.height }) ?? uri) : "";
  const cachedSource = usePropResource(sourceUri);
  return (
    <View style={style} onLayout={(event) => {
      const { width, height } = event.nativeEvent.layout;
      if (width !== size.width || height !== size.height) {
        setSize({ width, height });
      }
    }}>
      {!showFallback && loadedUri !== sourceUri ? <View pointerEvents="none" style={styles.loading}><Text style={styles.loadingText}>加载中</Text></View> : null}
      {showFallback || cachedSource ? <Image
        key={showFallback ? `fallback:${fallbackName}:${avatar}` : cachedSource}
        source={showFallback ? (avatar ? defaultAvatar : resolveBenefitIcon(fallbackName)) : { uri: cachedSource }}
        contentFit={avatar ? "cover" : "contain"}
        cachePolicy="memory-disk"
        tintColor={showFallback && !avatar ? backpackColors.textTertiary : undefined}
        onLoad={() => setLoadedUri(sourceUri)}
        onError={() => {
          if (!showFallback && sourceUri) { invalidatePropResource(sourceUri).catch(() => {}); }
          if (sourceUri && sourceUri !== uri) {
            setOriginalUri(uri);
          } else {
            setFailedUri(uri);
          }
        }}
        style={[StyleSheet.absoluteFill, avatar && { borderRadius: backpackSizes.avatar / 2 }]}
      /> : null}
    </View>
  );
}

type BackpackPropAnimationProps = {
  uri: string;
  coverUrl: string;
  vap?: boolean;
  nineSlice?: boolean;
  /** 动画加载失败时回退为静态封面 */
  fallbackName: string;
  style: StyleProp<ImageStyle>;
};

/** 道具动效播放：加载失败或播放出错时回落静态封面，不阻塞道具展示 */
export function BackpackPropAnimation({ uri, fallbackName, coverUrl, style, vap = false, nineSlice = false }: BackpackPropAnimationProps) {
  const [failedUri, setFailedUri] = useState("");
  const [loadedUri, setLoadedUri] = useState("");
  const cachedSource = usePropResource(vap ? undefined : uri);
  if (failedUri === uri) {
    return <BackpackCoverImage uri={coverUrl} fallbackName={fallbackName} style={style} />;
  }
  return (
    <View style={[style, styles.animationClip]}>
      {loadedUri !== uri ? <BackpackCoverImage uri={coverUrl} fallbackName={fallbackName} style={StyleSheet.absoluteFill} /> : null}
      {vap ? <VapPropPlayer source={uri} mode={nineSlice ? "nineSlice" : "fit"} onLoaded={() => setLoadedUri(uri)} onError={() => setFailedUri(uri)} style={StyleSheet.absoluteFill} /> : cachedSource ? <RNSvgaPlayer
        source={cachedSource}
        autoPlay
        loops={0}
        onLoaded={() => setLoadedUri(uri)}
        onError={() => { invalidatePropResource(uri).catch(() => {}); setFailedUri(uri); }}
        style={StyleSheet.absoluteFill}
      /> : null}
    </View>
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
  const { svgaUrl, vapUrl } = resolvePropMaterial(item);
  const animationUri = vapUrl ?? svgaUrl;
  const animationStyle = kind === "sheet" ? styles.coverOverlay : styles.cover;

  if (item.propType === "BADGE") {
    return (
      <View style={styles.preview}>
        {animationUri ? <BackpackPropAnimation uri={animationUri} vap={Boolean(vapUrl)} coverUrl={item.coverUrl} fallbackName="徽章" style={styles.cover} /> : <BackpackCoverImage uri={item.coverUrl} fallbackName="徽章" style={styles.cover} />}
      </View>
    );
  }

  if (item.propType === "AVATAR_FRAME") {
    return (
      <View style={styles.preview}>
        {kind === "sheet" ? (
          // 弹窗里把头像框叠在本人头像上预览佩戴效果，没有头像时用默认头像
          <BackpackCoverImage uri={headImage ?? ""} fallbackName="头像" avatar style={styles.avatar} />
        ) : null}
        {animationUri ? (
          <BackpackPropAnimation uri={animationUri} vap={Boolean(vapUrl)} coverUrl={item.coverUrl} fallbackName={fallbackName} style={animationStyle} />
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
          {animationUri ? (
            <BackpackPropAnimation uri={animationUri} vap={Boolean(vapUrl)} nineSlice coverUrl={item.coverUrl} fallbackName={fallbackName} style={StyleSheet.absoluteFill} />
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
      {animationUri ? (
        <BackpackPropAnimation uri={animationUri} vap={Boolean(vapUrl)} coverUrl={item.coverUrl} fallbackName={fallbackName} style={styles.cover} />
      ) : (
        <BackpackCoverImage uri={item.coverUrl} fallbackName={fallbackName} style={styles.cover} />
      )}
    </View>
  );
}

const { preview, cover, avatar, bubbleWidth, bubbleHeight } = backpackSizes;

const styles = StyleSheet.create({
  animationClip: { overflow: "hidden" },
  loading: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  loadingText: { color: "#CACACC", fontSize: 12 },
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
