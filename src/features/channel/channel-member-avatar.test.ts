import { describe, expect, it } from "vitest";
import { mergeChannelMemberFrames } from "./channel-member-avatar";

describe("频道成员头像框快照", () => {
  const existing = { propId: "old", coverUrl: "old.png" };
  const previous = new Map([["1", existing], ["2", existing]]);

  it("按成员 ID 合并其他用户的动效并移除已离房成员", () => {
    const frame = { propId: "new", coverUrl: "cover.png", animationUrl: "frame.svga", animationType: "SVGA" };
    const next = mergeChannelMemberFrames(["1", "3"], previous, [
      { userId: "1", appearance: { avatarFrame: frame } },
      { userId: "3", appearance: { avatarFrame: null } },
      { userId: "4", appearance: { avatarFrame: existing } },
    ]);
    expect([...next]).toEqual([["1", frame], ["3", null]]);
  });

  it("请求失败或装扮缺失保留旧数据，明确卸下时清除", () => {
    expect(mergeChannelMemberFrames(["1"], previous, null).get("1")).toEqual(existing);
    expect(mergeChannelMemberFrames(["1"], previous, [{ userId: "1", appearance: null }]).get("1")).toEqual(existing);
    expect(mergeChannelMemberFrames(["1"], previous, [{ userId: "1", appearance: { avatarFrame: null } }]).get("1")).toBeNull();
  });
});
