import { describe, expect, it } from "vitest";

import { parseChannelPasswordRejection } from "./channel-password";

describe("频道密码错误解析", () => {
  it("密码错误带剩余次数：换行成设计稿文案", () => {
    const result = parseChannelPasswordRejection("密码错误，您还有(4)次机会");
    expect(result).toEqual({ kind: "wrong", message: "密码错误，您还有 4 次机会" });
  });
  it("首次输错的原样透传", () => {
    const message = "房间密码错误，连续错误5次将锁定10分钟";
    expect(parseChannelPasswordRejection(message)).toEqual({ kind: "wrong", message });
  });
  it("第 5 次输错触发锁定：分钟换算成倒计时秒数", () => {
    const result = parseChannelPasswordRejection("密码错误，请10分钟后再试");
    expect(result).toEqual({ kind: "locked", secondsLeft: 600, message: "密码错误，请 10 分钟后再试" });
  });
  it("锁内重试：剩余秒数换算成分钟展示", () => {
    expect(parseChannelPasswordRejection("房间密码已锁定，剩余300秒")).toEqual({ kind: "locked", secondsLeft: 300, message: "密码错误，请 5 分钟后再试" });
    // 不足一分钟的剩余时间按 1 分钟起算
    expect(parseChannelPasswordRejection("房间密码已锁定，剩余59秒")).toEqual({ kind: "locked", secondsLeft: 59, message: "密码错误，请 1 分钟后再试" });
  });
  it("次数已达兜底文案：固定按 10 分钟展示且无倒计时", () => {
    expect(parseChannelPasswordRejection("密码错误次数已达5次，请稍后重试")).toEqual({ kind: "locked", secondsLeft: 0, message: "密码错误，请 10 分钟后再试" });
  });
  it("未知错误原样透传", () => {
    const message = "请求标识已使用，请重新输入密码";
    expect(parseChannelPasswordRejection(message)).toEqual({ kind: "wrong", message });
  });
});
