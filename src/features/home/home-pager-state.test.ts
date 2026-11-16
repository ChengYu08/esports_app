import { describe, expect, it } from "vitest";
import { createPagerSelection } from "./home-pager-state";

describe("频道分页状态", () => {
  it("忽略快速点击时过期的原生选中事件", () => {
    const pager = createPagerSelection();
    pager.request(1);
    pager.request(3);
    expect(pager.select(1)).toBe(false);
    expect(pager.select(3)).toBe(true);
    expect(pager.select(2)).toBe(true);
  });

  it("用户开始手动滑动时取消待处理的点击目标", () => {
    const pager = createPagerSelection();
    pager.request(3);
    pager.beginDrag();
    expect(pager.select(1)).toBe(true);
  });
});
