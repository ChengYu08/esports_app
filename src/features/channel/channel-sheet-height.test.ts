import { describe, expect, it } from "vitest";

import { CHANNEL_SHEET_HEIGHT_RATIO, channelSheetHeight } from "./channel-sheet-height";

describe("频道大厅弹层固定高度", () => {
  it("设计稿基准屏（高 812）上与设计稿面板高 550 基本一致", () => {
    expect(channelSheetHeight(812)).toBe(552);
  });

  it("任何窗口高度下都占窗口的固定比例，返回整数高度", () => {
    for (const windowHeight of [568, 667, 812, 932]) {
      const height = channelSheetHeight(windowHeight);
      expect(Number.isInteger(height)).toBe(true);
      expect(Math.abs(height / windowHeight - CHANNEL_SHEET_HEIGHT_RATIO)).toBeLessThan(0.001);
    }
  });
});
