import { describe, expect, it } from "vitest";

import { getCirclePublishGuardAction } from "@/features/circle/circle-publish-guard";

describe("getCirclePublishGuardAction", () => {
  it("未登录时要求登录", () => {
    expect(
      getCirclePublishGuardAction({ accessToken: null, isCompanion: false }),
    ).toBe("login");
  });

  it("已登录但不是陪玩时返回上一页", () => {
    expect(
      getCirclePublishGuardAction({
        accessToken: "token",
        userId: "user",
        isCompanion: false,
      }),
    ).toBe("back");
  });

  it("陪玩用户可以进入发布页", () => {
    expect(
      getCirclePublishGuardAction({
        accessToken: "token",
        userId: "user",
        isCompanion: true,
      }),
    ).toBe("allow");
  });

  it("缺少用户信息时仍要求登录", () => {
    expect(
      getCirclePublishGuardAction({
        accessToken: "token",
        userId: undefined,
        isCompanion: false,
      }),
    ).toBe("login");
  });
});
