/** 客户端道具素材：接口层已将 App 端字段映射到这些通用字段。 */
export type PropMaterial = {
  coverUrl?: string | null;
  animationUrl?: string | null;
  animationType?: string | null;
};

/** 只把 SVGA 地址交给 SVGA 播放器；其他格式回退静态素材。 */
export function resolvePropMaterial(material?: PropMaterial | null) {
  const coverUrl = material?.coverUrl?.trim() || undefined;
  const svgaUrl = material?.animationType === "SVGA" ? material.animationUrl?.trim() || undefined : undefined;
  return { coverUrl, svgaUrl, key: svgaUrl || coverUrl };
}
