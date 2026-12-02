/** 仅处理无签名参数的自有 OSS 图片，避免破坏其他来源的地址。 */
export function getCardImageUrl(value?: string | null) {
  const uri = value?.trim();
  if (!uri) {
    return undefined;
  }
  try {
    const url = new URL(uri);
    if (url.protocol === "https:" && url.hostname === "oss.yingbowl.com" && !url.search && !url.hash && /\.(png|jpe?g|webp)$/i.test(url.pathname)) {
      return `${uri}?x-oss-process=image/resize,w_1440/format,webp`;
    }
  } catch {
    return uri;
  }
  return uri;
}
