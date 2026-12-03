import { describe, expect, it, vi } from "vitest";
vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
import { blockedChannelEffects } from "./effect-blocking";
import type { EffectBlocking } from "./api/effect-blocking.api";

const items = { giftBanner: true, giftTrajectory: true, giftAnimation: true, entryEffect: true, mountAnimation: true };
const settings: EffectBlocking = { eligible: true, enabled: true, items };

describe("频道特效播放开关", () => {
  it("默认和未解锁权益时允许所有特效播放", () => {
    expect(Object.values(blockedChannelEffects())).toEqual([false, false, false, false, false]);
    expect(Object.values(blockedChannelEffects({ ...settings, eligible: false, enabled: false }))).toEqual([false, false, false, false, false]);
  });
  it("总开关关闭时屏蔽所有特效，即使子项保留开启", () => {
    expect(Object.values(blockedChannelEffects({ ...settings, enabled: false }))).toEqual([true, true, true, true, true]);
  });
  it("总开关开启时仅屏蔽关闭的子项", () => {
    expect(blockedChannelEffects({ ...settings, items: { ...items, giftTrajectory: false, mountAnimation: false } })).toEqual({
      giftBanner: false, giftTrajectory: true, giftAnimation: false, entryEffect: false, mountAnimation: true,
    });
  });
});
