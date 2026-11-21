import { describe, expect, it } from "vitest";

import {
  beginClubListScroll,
  initialClubListScrollState,
  settleClubListScroll,
} from "./club-list-scroll";

describe("club-list-scroll 滚动状态", () => {
  it("开始滚动时标记为滚动中", () => {
    const next = beginClubListScroll(initialClubListScrollState);
    expect(next).toEqual({ scrolling: true });
  });

  it("滚动稳定后恢复为静止状态", () => {
    const scrolling = beginClubListScroll(initialClubListScrollState);
    const settled = settleClubListScroll(scrolling);
    expect(settled).toEqual({ scrolling: false });
  });

  it("连续滚动时保持同一个状态对象", () => {
    const scrolling = beginClubListScroll(initialClubListScrollState);
    const next = beginClubListScroll(scrolling);
    expect(next).toBe(scrolling);
  });
});
