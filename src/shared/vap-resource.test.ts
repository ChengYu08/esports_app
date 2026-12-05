import { expect, it } from "vitest";
import { createVapConfigBox, parseVapResource } from "./vap-resource";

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
