import { describe, expect, it } from "vitest";
import { classifyRtcAccess, isTerminalRtcAccessStatus, rtcAccessTerminalMessage } from "./voice-rtc-access";

describe("语音准入分类", () => {
  it("关房、实例变更、封禁是终止状态，不在融云聊天室不算", () => {
    expect(isTerminalRtcAccessStatus("KICKED_BANNED")).toBe(true);
    expect(isTerminalRtcAccessStatus("ROOM_CLOSED")).toBe(true);
    expect(isTerminalRtcAccessStatus("ROOM_VERSION_CHANGED")).toBe(true);
    expect(isTerminalRtcAccessStatus("NOT_IN_CHATROOM")).toBe(false);
    expect(isTerminalRtcAccessStatus("READY")).toBe(false);
    expect(isTerminalRtcAccessStatus(undefined)).toBe(false);
  });

  it("暂时不在融云聊天室交给退避补偿，不能当成退房", () => {
    expect(classifyRtcAccess({ accessStatus: "NOT_IN_CHATROOM" })).toBe("not-in-chatroom");
  });

  it("就绪以及未带状态的历史响应都可以继续连接", () => {
    expect(classifyRtcAccess({ accessStatus: "READY" })).toBe("ready");
    expect(classifyRtcAccess({ token: "t", channelName: "pz_1_1" })).toBe("ready");
  });

  it("其余非就绪状态一律终止，未知状态不自动重连", () => {
    expect(classifyRtcAccess({ accessStatus: "ROOM_CLOSED" })).toBe("terminal");
    expect(classifyRtcAccess({ accessStatus: "SOMETHING_NEW" })).toBe("terminal");
  });

  it("终止提示优先使用服务端文案，缺失时按状态给出本地文案", () => {
    expect(rtcAccessTerminalMessage({ accessStatus: "ROOM_CLOSED", accessMessage: "服务端文案" })).toBe("服务端文案");
    expect(rtcAccessTerminalMessage({ accessStatus: "KICKED_BANNED" })).toBe("你已被移出房间，暂不可重新进入");
    expect(rtcAccessTerminalMessage({ accessStatus: "ROOM_VERSION_CHANGED" })).toBe("房间已重新开启，请重新进入");
    expect(rtcAccessTerminalMessage({ accessStatus: "ROOM_CLOSED" })).toBe("房间已关闭");
    expect(rtcAccessTerminalMessage({ accessStatus: "SOMETHING_NEW" })).toBe("当前房间已无法连接");
  });
});
