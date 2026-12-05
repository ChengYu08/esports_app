/** 服务端 VAP 道具配置中的两个独立素材地址。 */
export type VapResource = { configUrl: string; videoUrl: string };

/** 读取顶层 MP4 box 长度；size=0 表示延伸到文件结尾。 */
export function readMp4BoxHeader(header: Uint8Array, remaining: number) {
  if (header.length < 8 || remaining < 8) {
    throw new Error("MP4 结构不完整");
  }
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const raw = view.getUint32(0, false);
  let size = raw === 0 ? remaining : raw;
  if (raw === 1) {
    if (header.length < 16) {
      throw new Error("MP4 扩展长度不完整");
    }
    size = view.getUint32(8, false) * 0x100000000 + view.getUint32(12, false);
  }
  if (!Number.isSafeInteger(size) || size < (raw === 1 ? 16 : 8) || size > remaining) {
    throw new Error("MP4 box 长度无效");
  }
  return { size, type: String.fromCharCode(...header.slice(4, 8)), extendsToEnd: raw === 0 };
}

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
