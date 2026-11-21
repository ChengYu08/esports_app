import { describe, expect, it } from "vitest";

import { HOME_CONTENT_TABS, HOME_TABS } from "./home-tabs";

describe("HOME_TABS", () => {
  it("顶部频道不再包含大神", () => {
    expect(HOME_TABS).toEqual([
      { key: "home", label: "首页" },
      { key: "ranking", label: "排行榜" },
      { key: "circle", label: "盼友圈" },
    ]);
  });

  it("首页内容使用固定的大神与俱乐部双 tab", () => {
    expect(HOME_CONTENT_TABS).toEqual([
      { key: "god", label: "游戏大神" },
      { key: "club", label: "游戏俱乐部" },
    ]);
  });
});
