import { describe, expect, it } from "vitest";
import { dominantCardColor } from "./panxiang-card-color";

describe("盼享卡背景主色", () => {
  it("遮罩使用原始主色，按钮使用 HSL 调整后的主色", () => {
    const pixels = Uint8Array.from([100, 150, 200, 255, 100, 150, 200, 255, 200, 0, 0, 255]);
    expect(dominantCardColor(pixels, false)).toBe("#6496C8");
    expect(dominantCardColor(pixels)).toBe("#14304C");
  });

  it("数量相同时保留先达到最高数量的色块", () => {
    const pixels = Uint8Array.from([32, 64, 96, 255, 128, 160, 192, 255, 128, 160, 192, 255, 32, 64, 96, 255]);
    expect(dominantCardColor(pixels, false)).toBe("#80A0C0");
  });

  it("保留纯黑和纯白，忽略透明像素", () => {
    expect(dominantCardColor(Uint8Array.from([255, 255, 255, 255, 0, 0, 0, 0]))).toBe("#FFFFFF");
    expect(dominantCardColor(Uint8Array.from([0, 0, 0, 255]))).toBe("#000000");
    expect(dominantCardColor(Uint8Array.from([0, 0, 0, 0]))).toBeNull();
  });
});
