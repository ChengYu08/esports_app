import { describe, expect, it } from "vitest";

import {
  PROFILE_TABS,
  selectProfilePagerPages,
  type ProfileTab,
} from "./profile-pager-pages";

const pages: Record<ProfileTab, { key: string }> = {
  技能: { key: "skill" },
  评价: { key: "review" },
  盼友圈: { key: "circle" },
};

describe("个人主页分页", () => {
  it("关闭盼友圈时不向 PagerView 传入空子节点", () => {
    expect(PROFILE_TABS).toEqual(["技能", "评价"]);
    expect(selectProfilePagerPages(pages)).toEqual([
      pages.技能,
      pages.评价,
    ]);
  });

  it("重新开启盼友圈时按 tab 顺序恢复第三页", () => {
    expect(
      selectProfilePagerPages(pages, ["技能", "评价", "盼友圈"]),
    ).toEqual([pages.技能, pages.评价, pages.盼友圈]);
  });
});
