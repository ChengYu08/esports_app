import { afterEach, describe, expect, it, vi } from "vitest";

// Platform.OS 按用例切换；env 域名替换为测试桩；斩断 api/channel.api → axios/expo-constants 的导入链
const platformMock = vi.hoisted(() => ({ OS: "ios" as "ios" | "android" }));
vi.mock("react-native", () => ({ Platform: platformMock }));
vi.mock("@/core/config/env", () => ({
  env: { protocolBaseUrlIos: "https://djpc.example-ios.com", protocolBaseUrlAndroid: "https://dj.example-android.com" },
}));
vi.mock("./api/channel.api", () => ({ fetchClubChannelDirectory: vi.fn() }));

import { buildChannelRoomInviteLink } from "./channel-invite";

describe("频道大厅分享链接", () => {
  afterEach(() => {
    platformMock.OS = "ios";
  });

  it("iOS 环境生成与 PC 端一致的 /clubs/{clubId}?tab=channel&roomId 链接", () => {
    expect(buildChannelRoomInviteLink("88", "12")).toBe("https://djpc.example-ios.com/clubs/88?tab=channel&roomId=12");
  });

  it("Android 环境取 Android 侧 PC 域名", () => {
    platformMock.OS = "android";
    expect(buildChannelRoomInviteLink("88", "12")).toBe("https://dj.example-android.com/clubs/88?tab=channel&roomId=12");
  });
});
