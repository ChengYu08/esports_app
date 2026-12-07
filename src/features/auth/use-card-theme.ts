import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useEffect, useState } from "react";
import * as UPNG from "upng-js";
import { getPropResource } from "@/shared/prop-resource-cache";

/** 以缩略图像素的亮度中位数判断主题，透明区域按默认深色底合成。 */
export function isDarkCardPixels(pixels: Uint8Array, backgroundBrightness = 37) {
  const brightness: number[] = [];
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    const luminance = pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722;
    brightness.push(luminance * alpha + backgroundBrightness * (1 - alpha));
  }
  if (!brightness.length) {
    return backgroundBrightness < 128;
  }
  brightness.sort((a, b) => a - b);
  return brightness[Math.floor(brightness.length / 2)] < 128;
}

async function sampleCard(uri: string, signal: AbortSignal) {
  let thumbnail: File | undefined;
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let image: Awaited<ReturnType<NonNullable<typeof context>["renderAsync"]>> | undefined;
  try {
    const localUri = await getPropResource(uri, signal);
    context = ImageManipulator.manipulate(localUri);
    context.resize({ width: 32, height: 32 });
    image = await context.renderAsync();
    const result = await image.saveAsync({ format: SaveFormat.PNG });
    thumbnail = new File(result.uri);
    const bytes = await thumbnail.bytes();
    const decoded = UPNG.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    return isDarkCardPixels(new Uint8Array(UPNG.toRGBA8(decoded)[0]));
  } finally {
    image?.release();
    context?.release();
    try { thumbnail?.delete(); } catch { /* 临时文件已被清理 */ }
  }
}

/** 新素材或用户切换时不沿用旧结果；失败时使用默认深色主题。 */
export function useCardDarkTheme(uri?: string | null, active = true) {
  const [result, setResult] = useState<{ uri: string; dark: boolean } | null>(null);
  useEffect(() => {
    if (!uri || !active) {
      return;
    }
    const controller = new AbortController();
    sampleCard(uri, controller.signal).then((dark) => {
      if (!controller.signal.aborted) {
        setResult({ uri, dark });
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setResult({ uri, dark: true });
      }
    });
    return () => { controller.abort(); };
  }, [uri, active]);
  return uri && active && result?.uri === uri ? result.dark : true;
}
