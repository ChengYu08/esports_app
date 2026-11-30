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
        if (!entry.name.endsWith(".svga") || time <= cutoff || count >= MAX_FILES || bytes + size > MAX_BYTES) {
          removeFile(entry);
        } else {
          bytes += size;
          count += 1;
        }
      }
    }

    return {
      async read() {
        try {
          if (!file.exists) {
            return undefined;
          }
          const size = file.size ?? 0;
          if (size > 0 && size <= MAX_BYTES && (file.modificationTime ?? 0) > Date.now() - TTL_MS) {
            const base64 = await file.base64();
            if (base64) {
              return base64;
            }
          }
        } catch {
          // 读缓存失败时重新下载。
        }
        removeFile(file);
        return undefined;
      },
      write(base64: string) {
        // 等完整下载后再发布缓存文件，避免播放器读到写了一半的文件。
        if (base64.length > MAX_BYTES / 3 * 4) {
          return;
        }
        try {
          directory.create({ idempotent: true, intermediates: true });
          const tempName = `${key}-${randomUUID()}.tmp`;
          const temp = new File(directory, tempName);
          try {
            temp.write(base64, { encoding: "base64" });
            temp.rename(name);
            prune();
          } finally {
            removeFile(new File(directory, tempName));
          }
        } catch {
          // 磁盘缓存是可选的，写入失败仍可播放刚下载的素材。
        }
      },
      remove() {
        removeFile(file);
      },
    };
  } catch {
    return undefined;
  }
}
