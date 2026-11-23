export const CDN_BASE = "https://djoss.jiaolongge.cn/dj-oss-upload/pc/public";

/** 拼接与 PC 端一致的静态资源 CDN 地址。 */
export function cdn(path: string): string {
  return `${CDN_BASE}${path}`;
}
