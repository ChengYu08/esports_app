import { describe, expect, it } from "vitest";
import { selectOwnAvatarFrame } from "./avatar-frame-selection";

describe("本人头像框选择", () => {
  it("只向当前账号的头像提供头像框", () => {
    const frame = { propId: "frame-a" };
    const state = { accessToken: "token-a", user: { id: "1", avatarFrame: frame } };
    expect(selectOwnAvatarFrame(state, 1)).toBe(frame);
    expect(selectOwnAvatarFrame(state, "2")).toBeUndefined();
    expect(selectOwnAvatarFrame(state)).toBeUndefined();
    expect(selectOwnAvatarFrame({ ...state, accessToken: null }, "1")).toBeUndefined();
  });

  it("切换账号后旧用户不再使用新账号的头像框", () => {
    const next = { accessToken: "token-b", user: { id: "2", avatarFrame: { propId: "frame-b" } } };
    expect(selectOwnAvatarFrame(next, "1")).toBeUndefined();
    expect(selectOwnAvatarFrame(next, "2")?.propId).toBe("frame-b");
    expect(selectOwnAvatarFrame({ accessToken: null, user: null }, "1")).toBeUndefined();
  });
});
