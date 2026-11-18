import { beforeEach, describe, expect, it, vi } from "vitest";
import { handlePendingPushClick } from "./push-click-handler";

const mocks = vi.hoisted(() => ({
  consume: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("react-native", () => ({ NativeModules: {}, Platform: { OS: "android" } }));
vi.mock("expo-router", () => ({ router: { replace: mocks.replace } }));
vi.mock("../../../modules/expo-app-toolkit", () => ({
  default: { consumeRongPushClick: mocks.consume },
}));

describe("Android 融云通知点击", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("有待处理点击时进入首页", async () => {
    mocks.consume.mockReturnValue(true);
    await handlePendingPushClick();
    expect(mocks.replace).toHaveBeenCalledWith("/(tabs)");
  });

  it("没有待处理点击时不跳转", async () => {
    mocks.consume.mockReturnValue(false);
    await handlePendingPushClick();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
