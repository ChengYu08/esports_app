import { describe, expect, it } from "vitest";

import { HOME_CONTENT_TABS, HOME_TABS } from "./home-tabs";

describe("HOME_TABS", () => {
  it("发现页顶部不再展示排行榜和盼友圈入口", () => {
    expect(HOME_TABS).toEqual([{ key: "home", label: "首页" }]);
  });

  it("首页内容使用固定的大神与俱乐部双 tab", () => {
    expect(HOME_CONTENT_TABS).toEqual([
      { key: "god", label: "游戏大神" },
      { key: "club", label: "游戏俱乐部" },
    ]);
  });
});
