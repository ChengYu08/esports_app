import { runInNewContext } from "node:vm";
import { deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

import { createSvgaGiftDocument } from "./svga-gift-document";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");

function integer(value: number): Buffer {
  return value < 128 ? Buffer.from([value]) : Buffer.concat([Buffer.from([(value & 127) | 128]), integer(value >>> 7)]);
}
function bytes(field: number, value: Buffer | string) {
  const data = typeof value === "string" ? Buffer.from(value) : value;
  return Buffer.concat([integer(field * 8 + 2), integer(data.length), data]);
}
function protobuf(image?: Buffer, frames = 2, fps = 20) {
  return deflateSync(Buffer.concat([
    bytes(1, "2.0"), bytes(2, Buffer.concat([integer(24), integer(fps), integer(32), integer(frames)])),
    ...(image ? [bytes(3, Buffer.concat([bytes(1, "image"), bytes(2, image)]))] : []),
  ]));
}

// 自造最小 ZIP 素材，真实上游解析器必须完成解压和 movie.spec 解析。
function legacyZip(withMatte = false, missingMatte = false) {
  const frames = Array.from({ length: 2 }, () => ({ alpha: 1, layout: { width: 1, height: 1 }, transform: { a: 1, d: 1 } }));
  const sprites = withMatte ? [
    { imageKey: "image.matte", frames },
    { imageKey: "image", matteKey: "image.matte", frames },
    { imageKey: "image", matteKey: missingMatte ? "deleted.matte" : "", frames },
  ] : [];
  const entries = [
    { name: "movie.spec", data: Buffer.from(JSON.stringify({ movie: { viewBox: { width: 1, height: 1 }, fps: 20, frames: 2 }, images: { image: "image" }, sprites })) },
    { name: "image.png", data: png },
  ];
  let offset = 0;
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  for (const { name, data } of entries) {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) {
        crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      }
    }
    const filename = Buffer.from(name);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE((crc ^ 0xffffffff) >>> 0, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    local.push(header, filename, data);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50);
    directory.writeUInt16LE(20, 4);
    header.copy(directory, 6, 4, 30);
    directory.writeUInt32LE(offset, 42);
    central.push(directory, filename);
    offset += header.length + filename.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

async function prepare(data: Buffer, failBitmap = false, play = false, playCount = 1) {
  const imageSources: string[] = [];
  const events: { type: string; id?: string }[] = [];
  const frames: number[] = [];
  let requestedAt = 0;
  let finishedAt = 0;
  let round = 0;
  const scripts = [...createSvgaGiftDocument(data.toString("base64")).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
  const style = { setProperty() {} };
  class Div {
    style = style;
    clientWidth = 375;
    clientHeight = 812;
    querySelectorAll() { return []; }
    appendChild() {}
  }
  class Canvas {
    style = style;
    width = 375;
    height = 812;
    getContext() { return { clearRect() {}, save() {}, restore() {}, transform() {}, drawImage() {} }; }
  }
  class Bitmap {
    onload?: () => void;
    onerror?: () => void;
    set src(source: string) {
      imageSources.push(source);
      queueMicrotask(() => failBitmap ? this.onerror?.() : this.onload?.());
    }
  }
  class Request {
    status = 200;
    response = Uint8Array.from(data).buffer;
    onload?: () => void;
    open() {}
    send() { this.onload?.(); }
  }
  const stage = new Div();
  let report!: (value: { type: string }) => void;
  const result = new Promise<{ type: string }>((resolve) => { report = resolve; });
  const context = {
    document: {
      querySelectorAll: () => [], querySelector: () => stage, getElementById: () => stage,
      createElement: (type: string) => type === "img" ? new Bitmap() : new Canvas(),
    },
    HTMLDivElement: Div, HTMLCanvasElement: Canvas, XMLHttpRequest: Request,
    ReactNativeWebView: { postMessage: (json: string) => {
      const event = JSON.parse(json);
      events.push(event);
      if (play && (event.type === "ready" || (event.type === "finished" && round < playCount))) {
        queueMicrotask(() => {
          if (round === 0) {
            requestedAt = Date.now();
          }
          round += 1;
          (context as unknown as { __giftPlayback: { play: (id: string) => void } }).__giftPlayback.play(playCount === 1 ? "matte" : `matte:${round}`);
        });
      } else if (!play || event.type !== "started") {
        finishedAt = Date.now();
        report(event);
      }
    } },
    navigator: { userAgent: "test" }, setTimeout, clearTimeout, setImmediate, ArrayBuffer, Uint8Array, Date,
    recordFrame: (frame: number) => frames.push(frame),
    btoa: (value: string) => Buffer.from(value, "binary").toString("base64"),
    atob: (value: string) => Buffer.from(value, "base64").toString("binary"),
  };
  // 保留真实解析器和播放时钟，仅旁路记录最终绘制到的帧。
  scripts.splice(2, 0, `
    const originalOnFrame = SVGA.Player.prototype.onFrame;
    SVGA.Player.prototype.onFrame = function(callback) {
      originalOnFrame.call(this, (frame) => { recordFrame(frame); callback(frame); });
    };
  `);
  runInNewContext(scripts.join("\n"), Object.assign(context, { window: context }));
  return { event: await result, imageSources, events, frames, durationMs: finishedAt - requestedAt };
}

describe("真实随包 SVGA 解析器兼容性", () => {
  it.each([
    { frames: 96, fps: 12, duration: 5000 },
    { frames: 120, fps: 12, duration: 5000 },
    { frames: 251, fps: 25, duration: 5000 },
    { frames: 36, fps: 12, duration: 3000 },
  ])("真实播放器 $frames 帧/$fps fps 完整播到尾帧，耗时约 $duration ms", async ({ frames, fps, duration }) => {
    vi.useFakeTimers();
    try {
      const playback = prepare(protobuf(png, frames, fps), false, true);
      await vi.advanceTimersByTimeAsync(5300);
      const result = await playback;
      expect(result.event).toEqual({ type: "finished", id: "matte" });
      expect(result.frames.at(-1)).toBe(frames - 1);
      expect(result.durationMs).toBeGreaterThanOrEqual(duration);
      expect(result.durationMs).toBeLessThan(duration + 50);
      expect(result.events.filter(({ type }) => type === "finished")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it("真实播放器复用同一素材连续完整播放三份，每份均产生首帧和结束回执", async () => {
    vi.useFakeTimers();
    try {
      const playback = prepare(protobuf(png, 120, 12), false, true, 3);
      await vi.advanceTimersByTimeAsync(16000);
      const result = await playback;
      expect(result.events.filter(({ type }) => type === "started").map(({ id }) => id)).toEqual(["matte:1", "matte:2", "matte:3"]);
      expect(result.events.filter(({ type }) => type === "finished").map(({ id }) => id)).toEqual(["matte:1", "matte:2", "matte:3"]);
      expect(result.frames.filter((frame) => frame === 119)).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });
  it.each([
    { name: "PNG", data: png, mime: "image/png" },
    { name: "JFIF JPEG", data: Buffer.from("/9j/4AAQSkZJRg==", "base64"), mime: "image/jpeg" },
    { name: "Exif JPEG", data: Buffer.from("/9j/4UAAAAA=", "base64"), mime: "image/jpeg" },
    { name: "WebP", data: Buffer.from("UklGRgAAAABXRUJQ", "base64"), mime: "image/webp" },
  ])("protobuf 中的 $name 能进入位图解码且使用正确 MIME", async ({ data, mime }) => {
    const { event, imageSources } = await prepare(protobuf(data));
    expect(event).toEqual({ type: "ready" });
    expect(imageSources).toHaveLength(1);
    expect(imageSources[0]).toMatch(`data:${mime};base64,`);
  });

  it("旧 ZIP 素材能够解析并准备图片，不再报 incorrect header check", async () => {
    const { event, imageSources } = await prepare(legacyZip());
    expect(event).toEqual({ type: "ready" });
    expect(imageSources).toHaveLength(1);
  });

  it("蒙版组切换到普通图层能完成真实播放，不会在首帧读取 undefined.frames", async () => {
    const { event, events } = await prepare(legacyZip(true), false, true);
    expect(event).toEqual({ type: "finished", id: "matte" });
    expect(events).toEqual([{ type: "ready" }, { type: "started", id: "matte" }, { type: "finished", id: "matte" }]);
  });

  it("旧素材引用已删除的蒙版时仍可播放其余内容", async () => {
    expect((await prepare(legacyZip(true, true), false, true)).event).toEqual({ type: "finished", id: "matte" });
  });

  it("没有位图的矢量素材不等待图片加载", async () => {
    expect((await prepare(protobuf())).event).toEqual({ type: "ready" });
  });

  it("图片解码失败立即报告无效，不空等八秒", async () => {
    expect((await prepare(protobuf(png), true)).event).toEqual({ type: "invalid" });
  });

  it("损坏的二进制素材明确失败", async () => {
    expect((await prepare(Buffer.from("broken svga"))).event).toEqual({ type: "invalid" });
  });
});
