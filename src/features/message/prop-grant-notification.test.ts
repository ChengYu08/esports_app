import { describe, expect, it } from "vitest";
import { parsePropGrantNotification } from "./prop-grant-notification";

describe("道具发放通知识别", () => {
  it("解析服务端到账通知和道具名称", () => {
    expect(parsePropGrantNotification("### 道具发放通知\n\n恭喜您获得「黄金徽章」，道具已发放至您的账户，快去使用吧！")).toEqual({
      title: "道具发放通知", body: "恭喜您获得「黄金徽章」，道具已发放至您的账户，快去使用吧！", propName: "黄金徽章",
    });
  });
  it("合并发放保留通知文案，并按第一件道具定位", () => {
    const body = "恭喜您获得「专属坐骑、黄金徽章、聊天气泡」，道具已发放至您的账户，快去使用吧！";
    expect(parsePropGrantNotification(`### 道具发放通知\n\n${body}`)).toEqual({ title: "道具发放通知", body, propName: "专属坐骑" });
  });
  it("不把其他平台通知识别为道具发放", () => {
    expect(parsePropGrantNotification("### 其他通知\n\n恭喜您获得「黄金徽章」")).toBeNull();
    expect(parsePropGrantNotification("### 道具发放通知\n\n格式不完整")).toBeNull();
  });
});
