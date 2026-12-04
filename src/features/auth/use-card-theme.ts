import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useEffect, useState } from "react";
import * as UPNG from "upng-js";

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

async function sampleCard(uri: string) {
  let downloaded: File | undefined;
  let thumbnail: File | undefined;
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let image: Awaited<ReturnType<NonNullable<typeof context>["renderAsync"]>> | undefined;
  try {
    const target = new File(Paths.cache, `card-theme-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    downloaded = await File.downloadFileAsync(uri, target);
    context = ImageManipulator.manipulate(downloaded.uri);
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
    try { downloaded?.delete(); } catch { /* 临时文件已被清理 */ }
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
    let cancelled = false;
    sampleCard(uri).then((dark) => {
      if (!cancelled) {
        setResult({ uri, dark });
      }
    }).catch(() => {
      if (!cancelled) {
        setResult({ uri, dark: true });
      }
    });
    return () => { cancelled = true; };
  }, [uri, active]);
  return uri && active && result?.uri === uri ? result.dark : true;
}
