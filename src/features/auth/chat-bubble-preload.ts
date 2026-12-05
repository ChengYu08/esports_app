import { Image, type ImageRef } from "expo-image";
import { File } from "expo-file-system";
import { getPropResource } from "@/shared/prop-resource-cache";
import { Platform } from "react-native";

import { resolvePropMaterial, type PropMaterial } from "@/shared/prop-material";

const MAX_READY_IMAGES = 256;
const MAX_DECODED_IMAGES = 4;
const svgaFiles = new Map<string, string>();
const readyImages = new Set<string>();
const decodedImages = new Map<string, ImageRef>();
let generation = 0;

async function cacheSvga(url: string, signal?: AbortSignal) {
  const current = generation;
  const uri = await getPropResource(url, signal);
  if (current === generation && !signal?.aborted) {
    svgaFiles.set(url, uri);
  }
}

/** 预加载会话素材，下载去重和并发统一交给道具资源管理器。 */
export function preloadChatBubble(material?: PropMaterial | null, signal?: AbortSignal) {
  const { coverUrl, svgaUrl } = resolvePropMaterial(material, { imageOptimization: {} });
  if (svgaUrl && /^https?:\/\//i.test(svgaUrl) && !getPrefetchedBubbleSvga(svgaUrl)) {
    cacheSvga(svgaUrl, signal).catch(() => {});
  }
  if (coverUrl && /^https?:\/\//i.test(coverUrl) && !readyImages.has(coverUrl)) {
    const preloadCover = async () => {
      const current = generation;
      const localUri = await getPropResource(coverUrl, signal);
      if (signal?.aborted) {
        return;
      }
      if (await Image.prefetch(localUri, "memory-disk")) {
        if (current !== generation || signal?.aborted) {
          return;
        }
        readyImages.add(coverUrl);
        if (readyImages.size > MAX_READY_IMAGES) {
          const oldest = readyImages.values().next().value;
          if (oldest) {
            readyImages.delete(oldest);
          }
        }
        if (Platform.OS === "android") {
          const image = await Image.loadAsync(localUri, { maxWidth: 2048, maxHeight: 2048 });
          if (current === generation && !signal?.aborted && !image.isAnimated) {
            decodedImages.set(coverUrl, image);
            if (decodedImages.size > MAX_DECODED_IMAGES) {
              const oldest = decodedImages.keys().next().value;
              if (oldest) {
                decodedImages.delete(oldest);
              }
            }
          }
        }
      }
    };
    preloadCover().catch(() => {});
  }
}

export function getPrefetchedBubbleSvga(url?: string) {
  if (!url) {
    return undefined;
  }
  const uri = svgaFiles.get(url);
  if (!uri) {
    return undefined;
  }
  try {
    if (new File(uri).exists) {
      return uri;
    }
  } catch {
    // 缓存失效时继续使用网络地址。
  }
  svgaFiles.delete(url);
  return undefined;
}

export function forgetPrefetchedBubbleSvga(url: string) {
  svgaFiles.delete(url);
}

export function isPrefetchedBubbleImage(url?: string) {
  return Boolean(url && readyImages.has(url));
}

export function forgetPrefetchedBubbleImage(url: string) {
  readyImages.delete(url);
  decodedImages.delete(url);
}

export function clearPrefetchedBubbleResources() {
  generation += 1;
  svgaFiles.clear();
  readyImages.clear();
  decodedImages.clear();
}

export function getDecodedBubbleImage(url?: string) {
  return url ? decodedImages.get(url) : undefined;
}
