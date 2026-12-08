import { describe, expect, it } from "vitest";

import { getProfileTabs, resolveProfileTab } from "./profile-tabs";

describe("个人主页页签", () => {
  it("非陪玩自己的主页不展示盼友圈入口", () => {
    expect(getProfileTabs({ isMine: true, isCompanion: false })).toEqual([
      "技能",
      "评价",
      "礼物墙",
    ]);
  });

  it("陪玩自己的主页展示盼友圈入口", () => {
    expect(getProfileTabs({ isMine: true, isCompanion: true })).toContain("盼友圈");
  });

  it("他人主页保持展示盼友圈入口", () => {
    expect(getProfileTabs({ isMine: false, isCompanion: false })).toContain("盼友圈");
  });

  it("页签集合变化后将失效的当前页回退到技能", () => {
    const tabs = getProfileTabs({ isMine: true, isCompanion: false });

    expect(resolveProfileTab("盼友圈", tabs)).toBe("技能");
  });
});
