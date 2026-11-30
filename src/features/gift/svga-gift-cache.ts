import { openSvgaDiskCache } from "./svga-gift-disk-cache";
import { createSvgaGiftDocument } from "./svga-gift-document";

const DOWNLOAD_TIMEOUT_MS = 20_000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHED_DOCUMENTS = 4;
const MAX_CACHED_CHARACTERS = 12 * 1024 * 1024;
const documents = new Map<string, { html: string; expiresAt: number }>();
const pending = new Map<string, Promise<string>>();

export function getCachedSvgaDocument(url: string): string | undefined {
  const cached = documents.get(url);
  if (!cached) {
    return undefined;
  }
  documents.delete(url);
  if (cached.expiresAt <= Date.now()) {
    return undefined;
  }
  documents.set(url, cached);
  return cached.html;
}

function cacheDocument(url: string, html: string) {
  if (html.length > MAX_CACHED_CHARACTERS) {
    return;
  }
  documents.set(url, { html, expiresAt: Date.now() + CACHE_TTL_MS });
  while (documents.size > MAX_CACHED_DOCUMENTS
    || [...documents.values()].reduce((total, item) => total + item.html.length, 0) > MAX_CACHED_CHARACTERS) {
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

async function loadDocument(url: string, signal: AbortSignal) {
  const disk = await openSvgaDiskCache(url);
  const cached = await disk?.read();
  if (cached) {
    return createSvgaGiftDocument(cached);
  }
  const base64 = await downloadBase64(url, signal);
  if (!signal.aborted) {
    disk?.write(base64);
  }
  return createSvgaGiftDocument(base64);
}

export async function discardSvgaDocument(url: string) {
  documents.delete(url);
  const disk = await openSvgaDiskCache(url);
  disk?.remove();
}

export function loadSvgaDocument(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url)) {
    return Promise.reject(new Error("无效的礼物动效资源地址"));
  }
  const cached = getCachedSvgaDocument(url);
  if (cached !== undefined) {
    return Promise.resolve(cached);
  }
  const existing = pending.get(url);
  if (existing) {
    return existing;
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("礼物动效下载超时"));
    }, DOWNLOAD_TIMEOUT_MS);
  });
  const request = Promise.race([loadDocument(url, controller.signal), timeout]).then((html) => {
    cacheDocument(url, html);
    return html;
  }).finally(() => {
    clearTimeout(timer);
    pending.delete(url);
  });
  pending.set(url, request);
  return request;
}

export function preloadSvgaGift(url: string | undefined) {
  if (!url || pending.size >= 2 || getCachedSvgaDocument(url) !== undefined) {
    return;
  }
  // 预加载失败不打断选礼和下单；实际播放仍可重试并走原有降级。
  loadSvgaDocument(url).catch(() => {});
}
