import { type ImageProps, type ImageTransition } from "expo-image";
import { memo } from "react";

import { CachedImage } from "@/shared/ui/CachedImage";

/** 渐入时长：保持短促，长列表快速滑动时头像也能迅速呈现，不拖泥带水 */
const DEFAULT_FADE_DURATION_MS = 150;

export type FadeInImageProps = ImageProps & {
  /** 渐入动画时长（毫秒），默认 150ms */
  fadeDuration?: number;
};

/** 判断是否为网络图：只有网络图需要等下载后才显示，才有渐入的必要 */
function isRemoteSource(source: ImageProps["source"]): boolean {
  // SharedRef 类型无 uri 字段，先做 in 收窄再判断
  const hasUri = (item: unknown): item is { uri: string } =>
    typeof item === "object" && item != null && "uri" in item && typeof item.uri === "string";
  if (Array.isArray(source)) {
    return source.some(hasUri);
  }
  return hasUri(source);
}

/**
 * 网络图加载完成后原生渐入的图片组件，适合长列表大量头像的场景（首页俱乐部/大神列表）：
 * 渐入通过 expo-image 的 transition 属性实现，动画完全在原生 UI 线程执行，
 * 不经过 JS 线程、不触发额外渲染，滑动时不会造成卡顿。
 * 本地 require 资源即时渲染，自动跳过渐入，避免无意义的闪变。
 */
export const FadeInImage = memo(function FadeInImage({
  source,
  transition,
  fadeDuration = DEFAULT_FADE_DURATION_MS,
  ...props
}: FadeInImageProps) {
  // 调用方显式传入 transition 时完全尊重调用方；否则仅对网络图启用原生 cross-dissolve 渐入
  const finalTransition: ImageTransition | number | null | undefined =
    transition ??
    (isRemoteSource(source)
      ? { duration: fadeDuration, effect: "cross-dissolve", timing: "ease-out" }
      : undefined);
  return <CachedImage source={source} transition={finalTransition} {...props} />;
});
