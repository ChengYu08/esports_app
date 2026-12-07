/** 服务端 VAP 道具配置中的两个独立素材地址。 */
export type VapResource = { configUrl: string; videoUrl: string };

/** 检查原生解码器需要的帧尺寸，防止损坏的配置进入渲染器。 */
export function isVapConfig(value: unknown): boolean {
  if (!value || typeof value !== "object" || !("info" in value) || !value.info || typeof value.info !== "object") {
    return false;
  }
  const info = value.info as Record<string, unknown>;
  const isInteger = (number: unknown): number is number => typeof number === "number" && Number.isSafeInteger(number);
  const positive = (number: unknown): number is number => isInteger(number) && number > 0;
  const { w, h, videoW, videoH, fps } = info;
  if (info.v !== 2 || !positive(w) || !positive(h) || !positive(videoW) || !positive(videoH) || !positive(fps) || w > videoW || h > videoH) {
    return false;
  }
  const fitsVideo = (frame: unknown) => {
    if (!Array.isArray(frame) || frame.length !== 4) {
      return false;
    }
    const [x, y, width, height] = frame;
    return isInteger(x) && x >= 0 && isInteger(y) && y >= 0 && positive(width) && positive(height) &&
      x + width <= videoW && y + height <= videoH;
  };
  return fitsVideo(info.rgbFrame) && fitsVideo(info.aFrame);
}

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

type Mp4File = {
  offset: number | null;
  readonly size: number | null;
  readBytes: (length: number) => Uint8Array;
  writeBytes: (bytes: Uint8Array) => void;
};

/** 就地写入配置，保留原视频和媒体数据的偏移，无需把整个 MP4 读入内存。 */
export function writeVapConfig(file: Mp4File, configBytes: Uint8Array) {
  const total = file.size ?? 0;
  let offset = 0;
  let sawMedia = false;
  while (offset < total) {
    file.offset = offset;
    const box = readMp4BoxHeader(file.readBytes(Math.min(16, total - offset)), total - offset);
    if (offset === 0 && box.type !== "ftyp") {
      throw new Error("MP4 文件头无效");
    }
    if (box.type === "mdat") {
      sawMedia = true;
    }
    if (box.type === "vapc") {
      file.offset = offset + 4;
      file.writeBytes(new Uint8Array([0x66, 0x72, 0x65, 0x65]));
    }
    if (box.extendsToEnd) {
      if (box.size > 0xffffffff) {
        throw new Error("MP4 文件过大，无法组装");
      }
      const length = new Uint8Array(4);
      new DataView(length.buffer).setUint32(0, box.size, false);
      file.offset = offset;
      file.writeBytes(length);
    }
    offset += box.size;
  }
  if (!sawMedia) {
    throw new Error("MP4 文件缺少媒体数据");
  }
  file.offset = total;
  file.writeBytes(createVapConfigBox(configBytes));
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
