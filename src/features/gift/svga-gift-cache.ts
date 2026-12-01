import { openSvgaDiskCache } from "./svga-gift-disk-cache";
import { createSvgaGiftDocument } from "./svga-gift-document";
import type { SvgaGiftDocument } from "./svga-gift-source";
import { createGiftDownloadQueue, type GiftDownloadOptions } from "./svga-gift-download-queue";
import { recordGiftPerformance } from "./gift-performance";

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHED_DOCUMENTS = 4;
const MAX_CACHED_CHARACTERS = 12 * 1024 * 1024;
const documents = new Map<string, { document: SvgaGiftDocument; expiresAt: number; isAvailable?: () => boolean }>();

export function getCachedSvgaDocument(url: string): SvgaGiftDocument | undefined {
  const cached = documents.get(url);
  if (!cached) {
    return undefined;
  }
  documents.delete(url);
  if (cached.expiresAt <= Date.now() || cached.isAvailable?.() === false) {
    return undefined;
  }
  documents.set(url, cached);
  return cached.document;
}

function cacheDocument(url: string, document: SvgaGiftDocument, isAvailable?: () => boolean) {
  if ((document.html?.length ?? 0) > MAX_CACHED_CHARACTERS) {
    return;
  }
  documents.set(url, { document, isAvailable, expiresAt: Date.now() + CACHE_TTL_MS });
  while (documents.size > MAX_CACHED_DOCUMENTS
    || [...documents.values()].reduce((total, item) => total + (item.document.html?.length ?? 0), 0) > MAX_CACHED_CHARACTERS) {
    const oldest = documents.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    documents.delete(oldest);
  }
}

async function downloadBase64(url: string, signal: AbortSignal) {
  // 使用原生下载，播放不依赖 CDN 跨域配置。
  const response = await fetch(url, { signal, credentials: "omit" });
  if (!response.ok) {
    throw new Error("礼物动效下载失败");
  }
  const blob = await response.blob();
  try {
    if (signal.aborted) {
      throw new Error("礼物动效下载已取消");
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        const dataUrl = reader.result;
        if (typeof dataUrl === "string" && dataUrl.includes(";base64,")) {
          resolve(dataUrl.slice(dataUrl.indexOf(",") + 1));
        } else {
          reject(new Error("礼物动效资源读取失败"));
        }
      };
      reader.readAsDataURL(blob);
    });
  } finally {
    (blob as Blob & { close?: () => void }).close?.();
  }
}

async function loadDocument(url: string, signal: AbortSignal, onProgress: (progress: { bytesWritten: number; totalBytes: number }) => void, background: () => boolean) {
  const startedAt = Date.now();
  const disk = await openSvgaDiskCache(url);
  if (signal.aborted) {
    throw new Error("礼物动效下载已取消");
  }
  if (disk) {
    // 原生下载直接落盘，WebView 读取同目录素材，不经 RN 传输几十 MB 的 base64 HTML。
    const cached = await disk.read();
    const document = cached ?? await disk.download(signal, onProgress);
    recordGiftPerformance({ phase: "resource", durationMs: Date.now() - startedAt, cache: cached ? "disk" : "network" });
    return { document, isAvailable: disk.isAvailable };
  }
  if (background()) {
    // 后台预取必须能限流并直接落盘，不在 JS 中分配大型 base64。
    throw new Error("当前环境不支持礼物后台文件预取");
  }
  const base64 = await downloadBase64(url, signal);
  recordGiftPerformance({ phase: "resource", durationMs: Date.now() - startedAt, cache: "network" });
  return { document: { html: createSvgaGiftDocument(base64) } as SvgaGiftDocument };
}

const downloads = createGiftDownloadQueue(async (url, signal, onProgress, background) => {
  const { document, isAvailable } = await loadDocument(url, signal, onProgress, background);
  if (signal.aborted) {
    throw new Error("礼物动效下载已取消");
  }
  cacheDocument(url, document, isAvailable);
  return document;
});

export async function discardSvgaDocument(url: string) {
  documents.delete(url);
  const disk = await openSvgaDiskCache(url);
  disk?.remove();
}

export function loadSvgaDocument(url: string, options?: GiftDownloadOptions): Promise<SvgaGiftDocument> {
  if (!/^https?:\/\//i.test(url)) {
    return Promise.reject(new Error("无效的礼物动效资源地址"));
  }
  const cached = getCachedSvgaDocument(url);
  if (cached !== undefined) {
    recordGiftPerformance({ phase: "resource", durationMs: 0, cache: "memory" });
    return Promise.resolve(cached);
  }
  return downloads.request(url, options);
}

export function preloadSvgaGift(url: string | undefined) {
  if (!url || getCachedSvgaDocument(url) !== undefined) {
    return;
  }
  const controller = new AbortController();
  // 预加载失败不打断选礼和下单；实际播放仍可重试并走原有降级。
  loadSvgaDocument(url, { priority: "selected", signal: controller.signal }).catch(() => {});
  return () => controller.abort();
}

export const prioritizeSvgaGift = downloads.promote;
