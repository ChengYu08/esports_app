import { parseVapResource } from "./vap-resource";

/** 客户端道具素材：接口层已将 App 端字段映射到这些通用字段。 */
export type PropMaterial = {
  coverUrl?: string | null;
  animationUrl?: string | null;
  animationType?: string | null;
};

export type PropImageOptimization =
  | { kind?: "short-side"; shortSide?: number; quality?: number }
  | { kind: "card"; width?: number; height?: number }
  | { kind: "backpack"; width: number; height: number };

export type PropMaterialOptions = { imageOptimization?: PropImageOptimization };

/** 自有 OSS 图片按短边等比缩小，保留透明度；签名和外部地址不作改动。 */
export function optimizePropImage(uri: string | undefined, options?: PropImageOptimization) {
  if (!uri || !options) {
    return uri;
  }
  try {
    const url = new URL(uri);
    if (url.protocol !== "https:" || url.hostname !== "oss.yingbowl.com" || url.search || url.hash || !/\.(png|jpe?g|webp)$/i.test(url.pathname)) {
      return uri;
    }
    if (options.kind === "card") {
      if (options.width && options.height && options.width > 0 && options.height > 0) {
        return `${uri}?x-oss-process=image/resize,m_lfit,w_${Math.ceil(options.width * 2.5)},h_${Math.ceil(options.height * 2.5)},limit_1/format,webp/quality,Q_90`;
      }
      return `${uri}?x-oss-process=image/resize,w_1440/format,webp`;
    }
    if (options.kind === "backpack") {
      return `${uri}?x-oss-process=image/resize,m_lfit,w_${Math.ceil(options.width * 2)},h_${Math.ceil(options.height * 2)},limit_1/format,webp/quality,Q_85`;
    }
    const shortSide = Number.isFinite(options.shortSide) ? Math.max(300, Math.min(16384, Math.round(options.shortSide!))) : 600;
    const quality = Number.isFinite(options.quality) ? Math.max(1, Math.min(100, Math.round(options.quality!))) : 90;
    return `${uri}?x-oss-process=image/resize,s_${shortSide},limit_1/format,webp/quality,Q_${quality}`;
  } catch {
    return uri;
  }
}

/** 按动画格式选择播放器，配置不完整时仍可展示封面。 */
export function resolvePropMaterial(material?: PropMaterial | null, options?: PropMaterialOptions) {
  const originalCoverUrl = material?.coverUrl?.trim() || undefined;
  const coverUrl = optimizePropImage(originalCoverUrl, options?.imageOptimization);
  const svgaUrl = material?.animationType === "SVGA" ? material.animationUrl?.trim() || undefined : undefined;
  const vap = material?.animationType === "VAP" ? parseVapResource(material.animationUrl) : undefined;
  const vapUrl = vap ? JSON.stringify({ type: "VAP", vapcJsonUrl: vap.configUrl, vapcMp4Url: vap.videoUrl }) : undefined;
  return { coverUrl, svgaUrl, ...(vapUrl ? { vapUrl } : {}), key: svgaUrl || vapUrl || originalCoverUrl };
}
