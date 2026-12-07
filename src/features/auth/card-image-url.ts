import { optimizePropImage } from "@/shared/prop-material";

/** 仅处理无签名参数的自有 OSS 图片，避免破坏其他来源的地址。 */
export function getCardImageUrl(value?: string | null, size?: { width: number; height: number }) {
  const uri = value?.trim();
  if (!uri) {
    return undefined;
  }
  return optimizePropImage(uri, { kind: "card", ...size });
}
