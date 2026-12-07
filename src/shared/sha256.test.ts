import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { sha256Hex } from "./sha256";

// 对照 Node 原生实现，保证与 expo-crypto SHA-256 生成的缓存文件名完全一致
function nodeSha256Hex(input: string) {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

describe("同步 SHA-256", () => {
  it.each([
    "",
    "abc",
    "https://oss.yingbowl.com/bubble.svga",
    "https://oss.yingbowl.com/bubble.png?x-oss-process=image/resize,s_600,limit_1/format,webp/quality,Q_90",
    "包含中文与空格 的地址 https://example.com/气泡.png",
    "😀 emoji 与surrogate 𝄞 组合",
    "a".repeat(10000),
  ])("摘要与 Node 实现一致：%j", (input) => {
    expect(sha256Hex(input)).toBe(nodeSha256Hex(input));
  });

  it("标准测试向量 abc → ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
