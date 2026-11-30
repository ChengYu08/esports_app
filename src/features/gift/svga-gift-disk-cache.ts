import { createSvgaGiftDocument } from "./svga-gift-document";
import type { SvgaGiftDocument } from "./svga-gift-source";

const DIRECTORY_NAME = "gift-svga";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 96 * 1024 * 1024;
const MAX_FILES = 32;

export async function openSvgaDiskCache(url: string) {
  try {
    const [{ Directory, File, Paths }, { CryptoDigestAlgorithm, digestStringAsync, randomUUID }] = await Promise.all([
      import("expo-file-system"),
      import("expo-crypto"),
    ]);
    const key = await digestStringAsync(CryptoDigestAlgorithm.SHA256, url);
    const directory = new Directory(Paths.cache, DIRECTORY_NAME);
    const name = `${key}.svga`;
    const file = new File(directory, name);
    const documentFile = new File(directory, `${key}.html`);

    function removeFile(entry: InstanceType<typeof File>) {
      try {
        if (entry.exists) {
          entry.delete();
        }
      } catch {
        // 缓存可能已被系统清理，读写失败时继续正常播放。
      }
    }

    function prune() {
      const cutoff = Date.now() - TTL_MS;
      const entries = directory.list().flatMap((entry) => entry instanceof File
        ? [{ entry, size: entry.size ?? 0, time: entry.modificationTime ?? 0 }]
        : []);
      entries.sort((left, right) => right.time - left.time);
      let bytes = 0;
      let count = 0;
      for (const { entry, size, time } of entries) {
        // 并发下载的临时文件不能被另一个下载完成后的清理误删。
        if (!entry.name.endsWith(".svga")) {
          if (time <= cutoff) {
            removeFile(entry);
          }
          continue;
        }
        if (time <= cutoff || count >= MAX_FILES || bytes + size > MAX_BYTES) {
          removeFile(entry);
          removeFile(new File(directory, entry.name.replace(/\.svga$/, ".html")));
        } else {
          bytes += size;
          count += 1;
        }
      }
    }

    function isAvailable() {
      try {
        return file.exists && documentFile.exists && file.size > 0
          && (file.modificationTime ?? 0) > Date.now() - TTL_MS;
      } catch {
        return false;
      }
    }

    function createDocument(): SvgaGiftDocument {
      // 每次从磁盘恢复时更新小体积播放器页面，避免 App 更新后仍运行旧版脚本。
      documentFile.write(createSvgaGiftDocument(file.uri, "file"));
      return { uri: documentFile.uri, readAccessUrl: directory.uri };
    }

    return {
      isAvailable,
      async read() {
        try {
          if (!file.exists) {
            return undefined;
          }
          const size = file.size ?? 0;
          if (size > 0 && size <= MAX_BYTES && (file.modificationTime ?? 0) > Date.now() - TTL_MS) {
            return createDocument();
          }
        } catch {
          // 读缓存失败时重新下载。
        }
        removeFile(file);
        return undefined;
      },
      async download(signal: AbortSignal, onProgress?: (progress: { bytesWritten: number; totalBytes: number }) => void) {
        directory.create({ idempotent: true, intermediates: true });
        const tempName = `${key}-${randomUUID()}.tmp`;
        const temp = new File(directory, tempName);
        try {
          await File.downloadFileAsync(url, temp, { signal, onProgress });
          // 某些服务器没有 Content-Length 或完整进度事件，发布缓存前仍要核对实际字节数。
          onProgress?.({ bytesWritten: temp.size, totalBytes: temp.size });
          if (signal.aborted) {
            throw new Error("礼物动效下载已取消");
          }
          if (temp.size <= 0 || temp.size > MAX_BYTES) {
            throw new Error("礼物动效文件大小无效");
          }
          // 完整下载后才发布，失败和取消都不能留下半份缓存。
          removeFile(file);
          temp.rename(name);
          const document = createDocument();
          try {
            prune();
          } catch {
            // 清理旧素材失败不影响本次播放。
          }
          return document;
        } finally {
          removeFile(new File(directory, tempName));
        }
      },
      remove() {
        removeFile(file);
        removeFile(documentFile);
      },
    };
  } catch {
    return undefined;
  }
}
