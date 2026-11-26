import { describe, expect, it } from "vitest";

import { mapRongMessage, messagePreview, parseChannelInviteLink } from "./chat-message";

const TEXT_ENUMS = { image: 4, send: 0 };

describe("频道大厅邀请链接解析", () => {
  it("识别标准分享链接（tab 在前）", () => {
    expect(parseChannelInviteLink("https://djpc.yingbowl.com/clubs/88?tab=channel&roomId=12")).toEqual({ clubId: "88", roomId: "12" });
  });

  it("识别参数倒序链接（roomId 在前，对齐 PC 端 URL 参数无序语义）", () => {
    expect(parseChannelInviteLink("http://dj.panzhi.com/clubs/88?roomId=12&tab=channel")).toEqual({ clubId: "88", roomId: "12" });
  });

  it("整条链接的消息归一化为频道大厅邀请卡片", () => {
    const result = mapRongMessage({ messageUId: "m1", text: "https://djpc.yingbowl.com/clubs/88?tab=channel&roomId=12" }, TEXT_ENUMS);
    expect(result).toMatchObject({ kind: "channelInvite", clubId: "88", roomId: "12" });
    expect(result && messagePreview(result)).toBe("[频道大厅邀请]");
  });

  it("带说明文字的链接保持纯文本（仅整条链接才转卡片，对齐 PC 端）", () => {
    expect(mapRongMessage({ messageUId: "m2", text: "来玩 https://djpc.yingbowl.com/clubs/88?tab=channel&roomId=12" }, TEXT_ENUMS))
      .toMatchObject({ kind: "text" });
  });

  it("域名不参与校验（任意站点路径命中即可转卡片）", () => {
    expect(parseChannelInviteLink("https://fake.example.com/clubs/1?tab=channel&roomId=2")).toEqual({ clubId: "1", roomId: "2" });
  });

  it("拒绝额外参数、hash 与缺失参数", () => {
    expect(parseChannelInviteLink("https://djpc.yingbowl.com/clubs/88?tab=channel&roomId=12&channelShare=1")).toBeNull();
    expect(parseChannelInviteLink("https://djpc.yingbowl.com/clubs/88?tab=channel&roomId=12#frag")).toBeNull();
    expect(parseChannelInviteLink("https://djpc.yingbowl.com/clubs/88?tab=channel")).toBeNull();
    expect(parseChannelInviteLink("https://djpc.yingbowl.com/clubs/88?tab=gods&roomId=12")).toBeNull();
  });

  it("个人房链接不落入频道卡片分支", () => {
    expect(parseChannelInviteLink("https://djpc.yingbowl.com/chat?type=chat-room&id=9&v=1")).toBeNull();
    expect(mapRongMessage({ messageUId: "m3", text: "https://djpc.yingbowl.com/chat?type=chat-room&id=9&v=1" }, TEXT_ENUMS))
      .toMatchObject({ kind: "roomInvite" });
  });
});
