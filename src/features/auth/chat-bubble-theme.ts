import { File } from "expo-file-system";
import { captureRef, releaseCapture } from "react-native-view-shot";
import type { View } from "react-native";
import * as UPNG from "upng-js";

import { isDarkCardPixels } from "./use-card-theme";

const cache = new Map<string, Promise<boolean>>();
const SAMPLE_SIZE = 32;
type BubbleSize = { width: number; height: number };

function centerBounds(length: number, start: number, end: number, pixels: number) {
  const scale = Math.min(1, length / (start + end));
  const first = Math.ceil(start * scale / length * pixels);
  const last = Math.floor((length - end * scale) / length * pixels);
  if (last <= first) {
    const middle = Math.min(pixels - 1, Math.floor(start * scale / length * pixels));
    return [middle, middle + 1];
  }
  return [first, last];
}

/** 只采样文字所在的中心区域，避免气泡边框影响判断。 */
export function isDarkBubblePixels(pixels: Uint8Array, backgroundDark: boolean, width: number, height: number, size: BubbleSize) {
  const center: number[] = [];
  const [left, right] = centerBounds(size.width, 29, 27, width);
  const [top, bottom] = centerBounds(size.height, 25, 23, height);
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const offset = (y * width + x) * 4;
      center.push(pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3]);
    }
  }
  return isDarkCardPixels(new Uint8Array(center), backgroundDark ? 37 : 255);
}

/** 同一素材及背景只采样一次，避免消息列表重复截图和解码。 */
export function sampleChatBubbleTheme(view: View, key: string, backgroundDark: boolean, size: BubbleSize) {
  const cacheKey = `${backgroundDark ? "dark" : "light"}:${key}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const task = (async () => {
    const uri = await captureRef(view, { format: "png", result: "tmpfile", width: SAMPLE_SIZE, height: SAMPLE_SIZE });
    try {
      const bytes = await new File(uri).bytes();
      const decoded = UPNG.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      if (!decoded.width || !decoded.height) {
        throw new Error("气泡采样尺寸为空");
      }
      return isDarkBubblePixels(new Uint8Array(UPNG.toRGBA8(decoded)[0]), backgroundDark, decoded.width, decoded.height, size);
    } finally {
      releaseCapture(uri);
    }
  })();
  cache.set(cacheKey, task);
  if (cache.size > 128) {
    const oldest = cache.keys().next().value;
    if (oldest) {
      cache.delete(oldest);
    }
  }
  task.catch(() => {
    if (cache.get(cacheKey) === task) {
      cache.delete(cacheKey);
    }
  });
  return task;
}
