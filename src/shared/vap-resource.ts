/** 服务端 VAP 道具配置中的两个独立素材地址。 */
export type VapResource = { configUrl: string; videoUrl: string };

/** 将独立配置编码为标准 MP4 vapc box，供原生播放器识别。 */
export function createVapConfigBox(jsonBytes: Uint8Array): Uint8Array {
  const size = jsonBytes.length + 8;
  if (size > 0xffffffff) {
    throw new Error("VAP 配置文件过大");
  }
  const box = new Uint8Array(size);
  new DataView(box.buffer).setUint32(0, size, false);
  box.set([0x76, 0x61, 0x70, 0x63], 4);
  box.set(jsonBytes, 8);
  return box;
}

/** 解析服务端下发的 VAP 双文件配置，不接受其他协议或不完整配置。 */
export function parseVapResource(value?: string | null): VapResource | undefined {
  if (!value?.trim()) {
    return undefined;
  }
  try {
    const data: unknown = JSON.parse(value);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return undefined;
    }
    const record = data as Record<string, unknown>;
    if (typeof record.type !== "string" || record.type.toUpperCase() !== "VAP" || typeof record.vapcJsonUrl !== "string" || typeof record.vapcMp4Url !== "string") {
      return undefined;
    }
    const configUrl = record.vapcJsonUrl.trim();
    const videoUrl = record.vapcMp4Url.trim();
    const config = new URL(configUrl);
    const video = new URL(videoUrl);
    if (!["http:", "https:"].includes(config.protocol) || !["http:", "https:"].includes(video.protocol)) {
      return undefined;
    }
    return { configUrl, videoUrl };
  } catch {
    return undefined;
  }
}
