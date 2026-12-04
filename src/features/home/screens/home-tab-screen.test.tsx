import { describe, expect, it, vi } from "vitest";
import CircleHomeScreen from "@/features/expert-circle/CircleHomeScreen";
import ExpandCirclesScreen from "@/features/expert-circle/ExpandCirclesScreen";
import CircleFriendsScreen from "@/features/expert-circle/CircleFriendsScreen";

vi.mock("@/features/expert-circle/CircleHomeScreen", () => ({ default: () => null }));
vi.mock("@/features/expert-circle/ExpandCirclesScreen", () => ({ default: () => null }));
vi.mock("@/features/expert-circle/CircleFriendsScreen", () => ({ default: () => null }));

describe("游戏大神圈子主导航", () => {
  it("首页进入发现圈子，不再使用旧的视频热区首页", async () => {
    const route = await import("../../../app/(tabs)/index");
    expect(route.default).toBe(CircleHomeScreen);
  });
  it("扩圈进入圈子列表", async () => {
    const route = await import("../../../app/(tabs)/discover");
    expect(route.default).toBe(ExpandCirclesScreen);
  });
  it("圈友进入关注列表并保留消息入口", async () => {
    const route = await import("../../../app/(tabs)/message");
    expect(route.default).toBe(CircleFriendsScreen);
  });
});
