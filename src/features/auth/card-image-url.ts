/** 仅处理无签名参数的自有 OSS 图片，避免破坏其他来源的地址。 */
export function getCardImageUrl(value?: string | null, size?: { width: number; height: number }) {
  const uri = value?.trim();
  if (!uri) {
    return undefined;
  }
  try {
    const url = new URL(uri);
    if (url.protocol === "https:" && url.hostname === "oss.yingbowl.com" && !url.search && !url.hash && /\.(png|jpe?g|webp)$/i.test(url.pathname)) {
      if (size && size.width > 0 && size.height > 0) {
        return `${uri}?x-oss-process=image/resize,m_lfit,w_${Math.ceil(size.width * 2.5)},h_${Math.ceil(size.height * 2.5)},limit_1/format,webp/quality,Q_90`;
      }
      return `${uri}?x-oss-process=image/resize,w_1440/format,webp`;
    }
  } catch {
    return uri;
  }
  return uri;
}
