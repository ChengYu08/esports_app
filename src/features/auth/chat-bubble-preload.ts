import { Image, type ImageRef } from "expo-image";
import { Directory, File, Paths } from "expo-file-system";
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from "expo-crypto";
import { Platform } from "react-native";

import { resolvePropMaterial, type PropMaterial } from "@/shared/prop-material";

const MAX_CONCURRENT = 3;
const MAX_FILES = 64;
const MAX_BYTES = 96 * 1024 * 1024;
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 45000;
const MAX_READY_IMAGES = 256;
const MAX_DECODED_IMAGES = 4;
const queue: (() => Promise<void>)[] = [];
const pending = new Map<string, { signals: Set<AbortSignal>; keepAlive: boolean }>();
const svgaFiles = new Map<string, string>();
const readyImages = new Set<string>();
const decodedImages = new Map<string, ImageRef>();
let running = 0;

function drain() {
  while (running < MAX_CONCURRENT && queue.length) {
    const task = queue.shift();
    if (!task) {
      break;
    }
    running += 1;
    task().finally(() => {
      running -= 1;
      drain();
    });
  }
}

function enqueue(key: string, task: () => Promise<void>, signal?: AbortSignal) {
  if (signal?.aborted) {
    return;
  }
  const existing = pending.get(key);
  if (existing) {
    if (signal) {
      existing.signals.add(signal);
    } else {
      existing.keepAlive = true;
    }
    return;
  }
  const interested = { signals: new Set<AbortSignal>(), keepAlive: !signal };
  if (signal) {
    interested.signals.add(signal);
  }
  pending.set(key, interested);
  queue.push(async () => {
    try {
      if (!interested.keepAlive && [...interested.signals].every((item) => item.aborted)) {
        return;
      }
      await task();
    } catch {
      // 预加载失败不影响聊天，正式展示仍可从原地址加载。
    } finally {
      pending.delete(key);
    }
  });
  drain();
}

function prune(directory: Directory) {
  const entries = directory.list().filter((entry): entry is File => entry instanceof File && entry.name.endsWith(".svga"));
  entries.sort((a, b) => (b.modificationTime ?? 0) - (a.modificationTime ?? 0));
  let bytes = 0;
  entries.forEach((entry, index) => {
    bytes += entry.size ?? 0;
    if (index >= MAX_FILES || bytes > MAX_BYTES || (entry.modificationTime ?? 0) < Date.now() - MAX_AGE) {
      entry.delete();
    }
  });
}

async function cacheSvga(url: string) {
  const directory = new Directory(Paths.cache, "chat-bubble-svga");
  directory.create({ idempotent: true, intermediates: true });
  const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, url);
  const name = `${hash}.svga`;
  const file = new File(directory, name);
  if (file.exists && file.size > 0 && (file.modificationTime ?? 0) > Date.now() - MAX_AGE) {
    svgaFiles.set(url, file.uri);
    return;
  }
  const tempName = `${hash}-${randomUUID()}.tmp`;
  const temp = new File(directory, tempName);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    await File.downloadFileAsync(url, temp, {
      signal: controller.signal,
      onProgress: ({ bytesWritten }) => {
        if (bytesWritten > MAX_BYTES) {
          controller.abort();
        }
      },
    });
    if (!temp.exists || temp.size <= 0 || temp.size > MAX_BYTES) {
      return;
    }
    if (file.exists) {
      file.delete();
    }
    temp.rename(name);
    svgaFiles.set(url, file.uri);
    try {
      prune(directory);
    } catch {
      // 缓存清理失败不影响已下载的素材。
    }
  } finally {
    clearTimeout(timer);
    const remainingTemp = new File(directory, tempName);
    if (remainingTemp.exists) {
      remainingTemp.delete();
    }
  }
}

/** 预加载当前会话列表全部对象和本人素材，去重并限制并发。 */
export function preloadChatBubble(material?: PropMaterial | null, signal?: AbortSignal) {
  const { coverUrl, svgaUrl } = resolvePropMaterial(material, { imageOptimization: {} });
  if (coverUrl && /^https?:\/\//i.test(coverUrl) && !readyImages.has(coverUrl)) {
    enqueue(`image:${coverUrl}`, async () => {
      if (await Image.prefetch(coverUrl, "memory-disk")) {
        readyImages.add(coverUrl);
        if (readyImages.size > MAX_READY_IMAGES) {
          const oldest = readyImages.values().next().value;
          if (oldest) {
            readyImages.delete(oldest);
          }
        }
        if (Platform.OS === "android") {
          const image = await Image.loadAsync(coverUrl, { maxWidth: 2048, maxHeight: 2048 });
          if (!image.isAnimated) {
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
    }, signal);
  }
  if (svgaUrl && /^https?:\/\//i.test(svgaUrl) && !getPrefetchedBubbleSvga(svgaUrl)) {
    enqueue(`svga:${svgaUrl}`, () => cacheSvga(svgaUrl), signal);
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

export function getDecodedBubbleImage(url?: string) {
  return url ? decodedImages.get(url) : undefined;
}
