import { describe, expect, it } from "vitest";
import { parseReceptionCallNotice } from "./channel-reception-notice";

const valid = {
  callId: "6f1c2b3a-1111-2222-3333-444455556666",
  clubId: 2000112,
  roomId: "30100211",
  roomVersion: 0,
  channelId: "6",
  roomName: "接待一号厅",
  playerUserId: 123,
  playerName: " 菜菜小子 ",
  playerAvatar: "https://oss.example.com/a.jpg",
  calledAt: 1_700_000_000_000,
};

describe("频道呼叫接待通知解析", () => {
  it("解析合法 payload：ID 转字符串、文本去空白、roomVersion 允许 0", () => {
    const notice = parseReceptionCallNotice(valid);
    expect(notice).not.toBeNull();
    expect(notice).toEqual({
      key: "2000112:30100211",
      callId: valid.callId,
      clubId: "2000112",
      channelId: "6",
      roomId: "30100211",
      roomVersion: "0",
      roomName: "接待一号厅",
      playerName: "菜菜小子",
      playerAvatar: valid.playerAvatar,
      calledAt: valid.calledAt,
    });
  });

  it("缺省文本回退默认值", () => {
    const notice = parseReceptionCallNotice({ ...valid, roomName: "  ", playerName: "" });
    expect(notice?.roomName).toBe("频道房间");
    expect(notice?.playerName).toBe("用户");
  });

  it("关键字段非法时整条丢弃", () => {
    expect(parseReceptionCallNotice(null)).toBeNull();
    expect(parseReceptionCallNotice("cmd")).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, clubId: 0 })).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, roomId: "abc" })).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, roomVersion: -1 })).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, callId: "" })).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, callId: "x".repeat(37) })).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, calledAt: 0 })).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, calledAt: "soon" })).toBeNull();
    expect(parseReceptionCallNotice({ ...valid, clubId: 1.5 })).toBeNull();
  });
});
