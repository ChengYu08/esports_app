export const CARD_SAMPLE_SIZE = 40;
export const FALLBACK_CARD_PRIMARY = "#111111";

type ColorBucket = { count: number; r: number; g: number; b: number };

// 与 PC 一样统计整张缩略图的色块，忽略透明像素和接近纯白的高光。
export function dominantCardColor(pixels: Uint8Array | Uint8ClampedArray) {
  const buckets = new Map<number, ColorBucket>();

  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 200) {
      continue;
    }
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    if (r > 245 && g > 245 && b > 245) {
      continue;
    }

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  }

  let dominant: ColorBucket | undefined;
  for (const bucket of buckets.values()) {
    if (!dominant || bucket.count > dominant.count) {
      dominant = bucket;
    }
  }
  if (!dominant) {
    return FALLBACK_CARD_PRIMARY;
  }

  const { count, r, g, b } = dominant;
  const hex = [r, g, b].map((sum) => Math.round(sum / count).toString(16).padStart(2, "0"));
  return `#${hex.join("").toUpperCase()}`;
}
