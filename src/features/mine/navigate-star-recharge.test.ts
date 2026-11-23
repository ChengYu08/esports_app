import { beforeEach, describe, expect, it, vi } from "vitest";
import { navigateToStarRecharge } from "./navigate-star-recharge";

const mocks = vi.hoisted(() => ({
  os: "android" as "android" | "ios",
  push: vi.fn(),
}));

vi.mock("expo-router", () => ({
  router: { push: mocks.push },
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mocks.os;
    },
  },
}));

describe("navigateToStarRecharge", () => {
  beforeEach(() => {
    mocks.os = "android";
    mocks.push.mockClear();
  });

  it("Android 端不进行路由跳转", () => {
    navigateToStarRecharge();

    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("iOS 端进入充值页", () => {
    mocks.os = "ios";

    navigateToStarRecharge();

    expect(mocks.push).toHaveBeenCalledWith("/star-recharge");
  });
});
