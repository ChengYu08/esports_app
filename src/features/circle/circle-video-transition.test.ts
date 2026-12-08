import { describe, expect, it } from "vitest";

import { getCircleVideoTransition } from "./circle-video-transition";

describe("盼友圈视频滑动过渡", () => {
  it("当前视频保持完整尺寸和不透明度", () => {
    expect(getCircleVideoTransition(0)).toEqual({ opacity: 1 });
  });

  it("相邻视频只做轻微淡出，不改变位置和尺寸", () => {
    const transition = getCircleVideoTransition(0.5);
    expect(transition.opacity).toBeCloseTo(0.97);
    expect(Object.keys(transition)).toEqual(["opacity"]);
  });

  it("过渡进度超出一页时限制在边界内", () => {
    const transition = getCircleVideoTransition(-2);
    expect(transition).toEqual({ opacity: 0.94 });
  });
});
