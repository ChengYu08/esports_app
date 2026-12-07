import { expect, it } from "vitest";
import { createVapConfigBox, isVapConfig, parseVapResource, readMp4BoxHeader } from "./vap-resource";

it("接受画面和透明度区域合法的配置，并拒绝超出视频范围的区域", () => {
  const info = { v: 2, w: 100, h: 50, videoW: 160, videoH: 64, fps: 20, rgbFrame: [0, 0, 100, 50], aFrame: [104, 0, 50, 25] };
  expect(isVapConfig({ info })).toBe(true);
  expect(isVapConfig({ info: { ...info, aFrame: [130, 0, 50, 25] } })).toBe(false);
  expect(isVapConfig({ info: { ...info, rgbFrame: [-1, 0, 100, 50] } })).toBe(false);
  expect(isVapConfig({ info: { ...info, fps: 0 } })).toBe(false);
  expect(isVapConfig({})).toBe(false);
});

it("解析标准、扩展长度及延伸到文件末尾的 MP4 box", () => {
  expect(readMp4BoxHeader(new Uint8Array([0, 0, 0, 12, 102, 116, 121, 112]), 12)).toEqual({ size: 12, type: "ftyp", extendsToEnd: false });
  expect(readMp4BoxHeader(new Uint8Array([0, 0, 0, 0, 109, 100, 97, 116]), 100)).toEqual({ size: 100, type: "mdat", extendsToEnd: true });
  expect(readMp4BoxHeader(new Uint8Array([0, 0, 0, 1, 109, 111, 111, 118, 0, 0, 0, 0, 0, 0, 0, 16]), 16)).toEqual({ size: 16, type: "moov", extendsToEnd: false });
  expect(() => readMp4BoxHeader(new Uint8Array([0, 0, 0, 30, 109, 100, 97, 116]), 10)).toThrow();
});

it("按 MP4 box 格式编码 VAP 配置", () => {
  const payload = new TextEncoder().encode('{"info":{}}');
  const box = createVapConfigBox(payload);
  expect(new DataView(box.buffer).getUint32(0, false)).toBe(payload.length + 8);
  expect(Array.from(box.slice(4, 8))).toEqual([0x76, 0x61, 0x70, 0x63]);
  expect(box.slice(8)).toEqual(payload);
});

it("解析 VAP 配置中的独立素材地址并保留地址参数", () => {
  expect(parseVapResource(JSON.stringify({ type: "VAP", vapcJsonUrl: " https://example.com/a.json?x=1 ", vapcMp4Url: "https://example.com/a.mp4?x=2" }))).toEqual({ configUrl: "https://example.com/a.json?x=1", videoUrl: "https://example.com/a.mp4?x=2" });
});

it("缺少资源、协议无效或配置损坏时不返回可播放资源", () => {
  for (const input of ["", "{", "null", "[]", JSON.stringify({ type: "VAP", vapcJsonUrl: "file:///a", vapcMp4Url: "https://example.com/a.mp4" }), JSON.stringify({ type: "VAP", vapcJsonUrl: "https://example.com/a.json" })]) {
    expect(parseVapResource(input)).toBeUndefined();
  }
});
