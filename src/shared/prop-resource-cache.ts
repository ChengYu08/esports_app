import { randomUUID } from "expo-crypto";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import { useEffect, useState } from "react";
import { createPropResourceManager } from "./prop-resource-manager";
import { optimizePropImage, type PropImageOptimization } from "./prop-material";
import { sha256Hex } from "./sha256";
import { createVapConfigBox, parseVapResource, readMp4BoxHeader } from "./vap-resource";

let cacheGeneration = 0;
let checkedTemporaryFiles = false;
const resolvedResources = new Map<string, string>();
const MAX_RESOLVED_RESOURCES = 512;

function rememberResource(url: string, uri: string) {
  if (!uri.startsWith("file://")) {
    return;
  }
  resolvedResources.delete(url);
  resolvedResources.set(url, uri);
  if (resolvedResources.size > MAX_RESOLVED_RESOURCES) {
    const oldest = resolvedResources.keys().next().value;
    if (oldest) {
      resolvedResources.delete(oldest);
    }
  }
}

function cacheDirectory() {
  return new Directory(Paths.document, "member-prop-resources");
}

function cacheFile(url: string, hash: string) {
  const extension = /\.svga(?:[?#]|$)/i.test(url) ? "svga" : /\.mp4(?:[?#]|$)/i.test(url) ? "mp4" : /\.json(?:[?#]|$)/i.test(url) ? "json" : "image";
  return new File(cacheDirectory(), `${hash}.${extension}`);
}

function removeFile(file: File) {
  try {
    if (file.exists) {
      file.delete();
    }
  } catch {
    // 系统或用户可能已清除缓存，不应覆盖原有下载错误。
  }
}

const manager = createPropResourceManager({
  async load(url, signal) {
    if (signal.aborted) {
      throw new Error("道具资源请求已取消");
    }
    if (!/^https?:\/\//i.test(url)) {
      return url;
    }
    const generation = cacheGeneration;
    const directory = cacheDirectory();
    directory.create({ idempotent: true, intermediates: true });
    if (!checkedTemporaryFiles) {
      checkedTemporaryFiles = true;
      try {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        for (const entry of directory.list()) {
          if (entry instanceof File && entry.name.endsWith(".tmp") && (entry.modificationTime ?? 0) < cutoff) {
            removeFile(entry);
          }
        }
      } catch {
        // 清理中断的旧下载失败时不影响当前资源加载。
      }
    }
    const hash = sha256Hex(url);
    if (signal.aborted) {
      throw new Error("道具资源请求已取消");
    }
    const destination = cacheFile(url, hash);
    if (destination.exists && destination.size > 0) {
      return destination.uri;
    }
    const temp = new File(directory, `${hash}-${randomUUID()}.tmp`);
    const tempUri = temp.uri;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 45_000);
    };
    resetTimer();
    try {
      await File.downloadFileAsync(url, temp, { signal: controller.signal, onProgress: resetTimer });
      if (controller.signal.aborted || generation !== cacheGeneration || !temp.exists || temp.size <= 0) {
        throw new Error("道具资源为空");
      }
      if (destination.exists) {
        destination.delete();
      }
      await temp.move(destination);
      if (generation !== cacheGeneration) {
        removeFile(destination);
        throw new Error("道具缓存已清理");
      }
      return destination.uri;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      removeFile(new File(tempUri));
    }
  },
});

export async function getPropResource(url: string, signal?: AbortSignal, optimization?: PropImageOptimization) {
  url = getOptimizedPropUrl(url, optimization);
  if (signal?.aborted) {
    throw Object.assign(new Error("道具资源请求已取消"), { name: "AbortError" });
  }
  if (/^https?:\/\//i.test(url)) {
    const file = cacheFile(url, sha256Hex(url));
    if (file.exists && file.size > 0) {
      rememberResource(url, file.uri);
      return file.uri;
    }
  }
  const generation = cacheGeneration;
  const uri = await manager.get(url, { signal });
  if (generation === cacheGeneration && !signal?.aborted) {
    rememberResource(url, uri);
  }
  return uri;
}

/** 使用统一资源管理器下载 VAP 的配置和视频，两个地址分别参与去重和缓存。 */
export async function getVapPropResource(value: string, signal?: AbortSignal) {
  const resource = parseVapResource(value);
  if (!resource) {
    throw new Error("VAP 素材配置无效");
  }
  const [configUri, videoUri] = await Promise.all([
    getPropResource(resource.configUrl, signal),
    getPropResource(resource.videoUrl, signal),
  ]);
  let config: unknown;
  try {
    config = JSON.parse(await new File(configUri).text());
  } catch {
    await invalidatePropResource(resource.configUrl);
    throw new Error("VAP 素材配置文件无效");
  }
  if (signal?.aborted) {
    throw Object.assign(new Error("道具资源请求已取消"), { name: "AbortError" });
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    await invalidatePropResource(resource.configUrl);
    throw new Error("VAP 素材配置文件无效");
  }
  return { ...resource, config, configUri, videoUri };
}

const assembledVapManager = createPropResourceManager({
  async load(value, signal) {
    const generation = cacheGeneration;
    const { configUrl, videoUrl, videoUri, configUri } = await getVapPropResource(value, signal);
    const configBytes = await new File(configUri).bytes();
    const directory = cacheDirectory();
    directory.create({ idempotent: true, intermediates: true });
    const key = sha256Hex(JSON.stringify(["vap-assembled-v1", configUrl, videoUrl]));
    const result = new File(directory, `${key}.mp4`);
    if (result.exists && result.size > 0) {
      return result.uri;
    }
    const temp = new File(directory, `${key}-${randomUUID()}.tmp`);
    const tempUri = temp.uri;
    try {
      await new File(videoUri).copy(temp);
      if (signal.aborted || generation !== cacheGeneration) {
        throw new Error("VAP 组装已取消");
      }
      const handle = temp.open(FileMode.ReadWrite);
      try {
        const total = handle.size ?? 0;
        let offset = 0;
        let sawFtyp = false;
        while (offset < total) {
          handle.offset = offset;
          const box = readMp4BoxHeader(handle.readBytes(Math.min(16, total - offset)), total - offset);
          if (offset === 0) {
            sawFtyp = box.type === "ftyp";
          }
          if (box.type === "vapc") {
            handle.offset = offset + 4;
            handle.writeBytes(new Uint8Array([0x66, 0x72, 0x65, 0x65]));
          }
          if (box.extendsToEnd) {
            if (box.size > 0xffffffff) {
              throw new Error("MP4 文件过大，无法组装");
            }
            const length = new Uint8Array(4);
            new DataView(length.buffer).setUint32(0, box.size, false);
            handle.offset = offset;
            handle.writeBytes(length);
          }
          offset += box.size;
        }
        if (!sawFtyp || offset !== total) {
          throw new Error("MP4 结构无效");
        }
        handle.offset = total;
        handle.writeBytes(createVapConfigBox(configBytes));
      } finally {
        handle.close();
      }
      if (signal.aborted || generation !== cacheGeneration) {
        throw new Error("VAP 组装已取消");
      }
      if (result.exists) {
        result.delete();
      }
      await temp.move(result);
      if (generation !== cacheGeneration) {
        removeFile(result);
        throw new Error("道具缓存已清理");
      }
      return result.uri;
    } finally {
      removeFile(new File(tempUri));
    }
  },
});

/** 同一组 VAP 素材只组装一次，取消一个调用方不影响其他调用方。 */
export function getAssembledVapResource(value: string, signal?: AbortSignal) {
  const resource = parseVapResource(value);
  if (!resource) {
    return Promise.reject(new Error("VAP 素材配置无效"));
  }
  return assembledVapManager.get(JSON.stringify({ type: "VAP", vapcJsonUrl: resource.configUrl, vapcMp4Url: resource.videoUrl }), { signal });
}

/** 播放器或图片解码失败时移除损坏资源，后续请求可重新下载。 */
export async function invalidatePropResource(url: string) {
  resolvedResources.delete(url);
  removeFile(cacheFile(url, sha256Hex(url)));
}

/** 清理用户主动删除的道具缓存，同时阻止正在下载的旧任务重新写入。 */
export function clearPropResources() {
  cacheGeneration += 1;
  resolvedResources.clear();
  const directory = cacheDirectory();
  if (directory.exists) {
    directory.delete();
  }
}

export function getPropResourcesSize() {
  const directory = cacheDirectory();
  return directory.exists ? Math.max(0, directory.size ?? 0) : 0;
}

/** 复用现有 OSS 压缩规则；非图片或不支持优化的 URL 保持不变。 */
export function getOptimizedPropUrl(url: string, options?: PropImageOptimization) {
  return optimizePropImage(url, options) ?? url;
}

/** 同步探测已缓存的本地文件：缓存文件名按 URL 摘要确定性命名，无需等待任何异步操作。
 *  让气泡等素材在挂载首帧就能拿到 file:// 地址，避免「默认底色→图片」延迟交换。 */
export function peekPropResource(value?: string | null, optimization?: PropImageOptimization) {
  if (!value) {
    return undefined;
  }
  const url = getOptimizedPropUrl(value, optimization);
  const remembered = resolvedResources.get(url);
  if (remembered) {
    try {
      if (new File(remembered).exists) {
        return remembered;
      }
    } catch {
      // 内存记录失效时继续按确定性路径探测。
    }
    resolvedResources.delete(url);
  }
  if (!/^https?:\/\//i.test(url)) {
    return undefined;
  }
  const file = cacheFile(url, sha256Hex(url));
  if (file.exists && file.size > 0) {
    rememberResource(url, file.uri);
    return file.uri;
  }
  return undefined;
}

/** 请求变更或组件卸载后忽略旧请求结果。 */
export function usePropResource(value?: string | null, optimization?: PropImageOptimization) {
  const url = value ? getOptimizedPropUrl(value, optimization) : undefined;
  const [result, setResult] = useState<{ url: string; uri: string } | null>(() => {
    const uri = peekPropResource(value, optimization);
    return url && uri ? { url, uri } : null;
  });
  useEffect(() => {
    if (!url) {
      return;
    }
    const controller = new AbortController();
    getPropResource(url, controller.signal).then((uri) => {
      if (!controller.signal.aborted) {
        setResult({ url, uri });
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setResult({ url, uri: url });
      }
    });
    return () => controller.abort();
  }, [url]);
  return result && result.url === url ? result.uri : url ? resolvedResources.get(url) : undefined;
}
