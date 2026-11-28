import { describe, expect, it } from "vitest";
import { dominantCardColor } from "./panxiang-card-color";

describe("盼享卡背景主色", () => {
  it("用出现最多的色块计算主色，忽略透明像素和白色高光", () => {
    const pixels = Uint8ClampedArray.from([
      24, 23, 25, 255,
      26, 25, 27, 255,
      28, 27, 29, 255,
      120, 108, 150, 255,
      121, 109, 151, 255,
      255, 255, 255, 255,
      255, 255, 255, 255,
      255, 255, 255, 255,
      255, 255, 255, 255,
      180, 10, 0, 0,
      180, 10, 0, 20,
      180, 10, 0, 120,
      180, 10, 0, 199,
    ]);

    expect(dominantCardColor(pixels)).toBe("#1A191B");
  });

  it("色块数量相同的时候优先取最早出现的色块", () => {
    expect(dominantCardColor(Uint8Array.from([33, 66, 99, 255, 12, 24, 36, 255]))).toBe("#214263");
  });

  it("无有效像素时回退到 PC 的默认主色", () => {
    expect(dominantCardColor(Uint8Array.from([255, 255, 255, 255, 0, 0, 0, 0]))).toBe("#111111");
  });
});
