import { describe, expect, it } from "vitest";

import { HOME_TABS } from "./home-tabs";

describe("HOME_TABS", () => {
  it("盼友圈位于首页顶部频道最后一项", () => {
    expect(HOME_TABS).toEqual([
      { key: "home", label: "首页" },
      { key: "god", label: "大神" },
      { key: "ranking", label: "排行榜" },
      { key: "circle", label: "盼友圈" },
    ]);
  });
});
