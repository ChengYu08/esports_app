export const CARD_SAMPLE_SIZE = 40;
export const FALLBACK_CARD_PRIMARY = "#111111";

/** 返回不透明像素中占比最多的颜色组，可选择调整 HSL 饱和度和明度。 */
export function dominantCardColor(data: Uint8Array | Uint8ClampedArray, adjust = true): string | null {
  // 将相近颜色归为一组，避免渐变图片中零散的纯黑像素被误判为主色。
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>()
  let best: { count: number; r: number; g: number; b: number } | undefined
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) {
      continue
    }
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const color = (r << 16) | (g << 8) | b
    // 纯黑和纯白单独统计，保证它们成为主色时不做色值调整。
    const key = color === 0 ? 4096 : color === 0xffffff ? 4097 : ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
    bucket.count += 1
    bucket.r += r
    bucket.g += g
    bucket.b += b
    buckets.set(key, bucket)
    if (!best || bucket.count > best.count) {
      best = bucket
    }
  }
  if (!best) {
    return null
  }
  if (best.r === 0 && best.g === 0 && best.b === 0) {
    return '#000000'
  }
  if (best.r === 255 * best.count && best.g === 255 * best.count && best.b === 255 * best.count) {
    return '#FFFFFF'
  }

  if (!adjust) {
    const count = best.count
    return `#${[best.r, best.g, best.b].map((sum) => Math.round(sum / count).toString(16).padStart(2, '0')).join('').toUpperCase()}`
  }

  const r = best.r / best.count / 255
  const g = best.g / best.count / 255
  const b = best.b / best.count / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const lightness = (max + min) / 2
  let hue = 0
  if (delta) {
    if (max === r) {
      hue = ((g - b) / delta) % 6
    } else if (max === g) {
      hue = (b - r) / delta + 2
    } else {
      hue = (r - g) / delta + 4
    }
    hue = (hue * 60 + 360) % 360
  }
  const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0
  const adjustedSaturation = Math.min(1, saturation + 0.1)
  const adjustedLightness = Math.max(0, lightness - 0.4)
  const chroma = (1 - Math.abs(2 * adjustedLightness - 1)) * adjustedSaturation
  const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1))
  const offset = adjustedLightness - chroma / 2
  let channels: number[]
  if (hue < 60) {
    channels = [chroma, x, 0]
  } else if (hue < 120) {
    channels = [x, chroma, 0]
  } else if (hue < 180) {
    channels = [0, chroma, x]
  } else if (hue < 240) {
    channels = [0, x, chroma]
  } else if (hue < 300) {
    channels = [x, 0, chroma]
  } else {
    channels = [chroma, 0, x]
  }
  return `#${channels.map((channel) => Math.round((channel + offset) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`
}
