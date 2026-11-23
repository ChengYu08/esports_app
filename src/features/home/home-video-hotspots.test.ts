import { describe, expect, it } from "vitest";

import {
  HOME_VIDEO_HOTSPOTS,
  projectHotspotToViewport,
} from "./home-video-hotspots";

describe("首页视频热区坐标", () => {
  it("视频原始尺寸下保持设计坐标", () => {
    const hotspot = HOME_VIDEO_HOTSPOTS[0];
    const frame = projectHotspotToViewport(hotspot.frame, {
      width: 720,
      height: 1280,
    });

    expect(frame).toEqual({ left: 275, top: 15, width: 370, height: 220 });
  });

  it("窄屏使用 cover 横向裁切后仍与画面同步", () => {
    const frame = projectHotspotToViewport(
      { x: 360, y: 245, width: 155, height: 175 },
      { width: 390, height: 800 },
    );

    expect(frame.left).toBe(195);
    expect(frame.top).toBeCloseTo(153.125);
    expect(frame.width).toBeCloseTo(96.875);
    expect(frame.height).toBeCloseTo(109.375);
  });

  it.each([
    ["小屏手机", 320, 640],
    ["标准安卓", 360, 720],
    ["标准 iPhone", 390, 780],
    ["高屏安卓", 412, 840],
    ["大屏手机", 430, 880],
  ])("%s 上所有热区都跟随视频特征点", (_name, width, height) => {
    const scale = Math.max(width / 720, height / 1280);
    const offsetX = (width - 720 * scale) / 2;
    const offsetY = (height - 1280 * scale) / 2;

    HOME_VIDEO_HOTSPOTS.forEach((hotspot) => {
      const frame = projectHotspotToViewport(hotspot.frame, { width, height });
      const expectedCenterX =
        offsetX + (hotspot.frame.x + hotspot.frame.width / 2) * scale;
      const expectedCenterY =
        offsetY + (hotspot.frame.y + hotspot.frame.height / 2) * scale;

      expect(frame.left).toBeLessThanOrEqual(expectedCenterX);
      expect(frame.left + frame.width).toBeGreaterThanOrEqual(expectedCenterX);
      expect(frame.top).toBeLessThanOrEqual(expectedCenterY);
      expect(frame.top + frame.height).toBeGreaterThanOrEqual(expectedCenterY);
      expect(frame.left).toBeGreaterThanOrEqual(0);
      expect(frame.top).toBeGreaterThanOrEqual(0);
      expect(frame.left + frame.width).toBeLessThanOrEqual(width);
      expect(frame.top + frame.height).toBeLessThanOrEqual(height);
      expect(frame.width).toBeGreaterThanOrEqual(44);
      expect(frame.height).toBeGreaterThanOrEqual(44);
    });
  });
});
