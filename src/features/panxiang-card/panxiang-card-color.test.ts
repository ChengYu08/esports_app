import { describe, expect, it } from "vitest";
import {
  dominantCardColor,
  getContrastRatio,
  getContrastingColor,
  MIN_BUTTON_CONTRAST,
  resolveCardButtonColors,
} from "./panxiang-card-color";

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

describe("盼享卡按钮对比度", () => {
  it("深色采样主色时按钮用白底 + 采样色字", () => {
    expect(resolveCardButtonColors({
      invalid: false,
      configuredTextColor: null,
      sampledButtonColor: "#14304C",
    })).toEqual({ background: "#FFFFFF", text: "#14304C" });
  });

  it("浅色采样主色时按钮用黑底，并保证对比度达标", () => {
    const colors = resolveCardButtonColors({
      invalid: false,
      configuredTextColor: null,
      sampledButtonColor: "#E8E8E8",
    });
    expect(colors.background).toBe("#000000");
    expect(getContrastRatio(colors.background, colors.text)).toBeGreaterThanOrEqual(MIN_BUTTON_CONTRAST);
  });

  it("配置文字色时按钮底用配置色，文字取对比色", () => {
    expect(resolveCardButtonColors({
      invalid: false,
      configuredTextColor: "#FFFFFF",
      sampledButtonColor: "#14304C",
    })).toEqual({ background: "#FFFFFF", text: "#14304C" });

    expect(resolveCardButtonColors({
      invalid: false,
      configuredTextColor: "#FFCCCC",
      sampledButtonColor: null,
    })).toEqual({
      background: "#FFCCCC",
      text: getContrastingColor("#FFCCCC"),
    });
  });

  it("失效卡固定白底黑字", () => {
    expect(resolveCardButtonColors({
      invalid: true,
      configuredTextColor: null,
      sampledButtonColor: "#14304C",
    })).toEqual({ background: "#FFFFFF", text: "#000000" });
  });
});
