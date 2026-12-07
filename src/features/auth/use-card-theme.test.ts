import { describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => ({ File: class {}, Paths: {} }));
vi.mock("expo-image-manipulator", () => ({ ImageManipulator: {}, SaveFormat: {} }));
import { isDarkCardPixels } from "./use-card-theme";

describe("名片明暗采样", () => {
  it("区分深色和浅色，并忽略少量反差装饰", () => {
    expect(isDarkCardPixels(new Uint8Array([10, 10, 10, 255, 255, 255, 255, 255, 20, 20, 20, 255]))).toBe(true);
    expect(isDarkCardPixels(new Uint8Array([225, 225, 225, 255, 0, 0, 0, 255, 240, 240, 240, 255]))).toBe(false);
  });
  it("透明或无像素时回退为深色底", () => {
    expect(isDarkCardPixels(new Uint8Array([255, 255, 255, 0]))).toBe(true);
    expect(isDarkCardPixels(new Uint8Array())).toBe(true);
  });
});
