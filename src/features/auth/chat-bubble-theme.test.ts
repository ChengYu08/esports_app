import { describe, expect, it, vi } from "vitest";
import { isDarkBubblePixels } from "./chat-bubble-theme";

vi.mock("expo-file-system", () => ({ File: class {}, Paths: {} }));
vi.mock("expo-image-manipulator", () => ({ ImageManipulator: {}, SaveFormat: {} }));
vi.mock("react-native-view-shot", () => ({}));

describe("聊天气泡中心亮度", () => {
  it("不受深浅相反的边框影响", () => {
    const pixels = new Uint8Array(32 * 32 * 4).fill(255);
    for (let y = 8; y < 24; y += 1) {
      for (let x = 8; x < 24; x += 1) {
        const offset = (y * 32 + x) * 4;
        pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 10;
      }
    }
    expect(isDarkBubblePixels(pixels, false, 32, 32, { width: 116, height: 96 })).toBe(true);
    pixels.fill(0);
    for (let y = 8; y < 24; y += 1) {
      for (let x = 8; x < 24; x += 1) {
        const offset = (y * 32 + x) * 4;
        pixels.fill(255, offset, offset + 4);
      }
    }
    expect(isDarkBubblePixels(pixels, true, 32, 32, { width: 116, height: 96 })).toBe(false);
  });

  it("透明中心按场景底色处理", () => {
    const pixels = new Uint8Array(32 * 32 * 4);
    expect(isDarkBubblePixels(pixels, true, 32, 32, { width: 116, height: 96 })).toBe(true);
    expect(isDarkBubblePixels(pixels, false, 32, 32, { width: 116, height: 96 })).toBe(false);
  });

  it("短气泡只检测九宫格内部，忽略宽边框", () => {
    const pixels = new Uint8Array(96 * 96 * 4).fill(255);
    for (let y = 45; y < 55; y += 1) {
      for (let x = 44; x < 55; x += 1) {
        const offset = (y * 96 + x) * 4;
        pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 0;
      }
    }
    expect(isDarkBubblePixels(pixels, false, 96, 96, { width: 64, height: 54 })).toBe(true);
  });
});
