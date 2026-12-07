import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchEffectBlocking, setEffectBlocking, setEffectBlockingItem } from "./effect-blocking.api";

const mocks = vi.hoisted(() => ({ apiClient: vi.fn() }));
vi.mock("@/core/network/api-client", () => ({ apiClient: mocks.apiClient }));
const settings = { eligible: true, enabled: true, items: { giftBanner: false, giftTrajectory: true, giftAnimation: false, entryEffect: false, mountAnimation: false } };

beforeEach(() => mocks.apiClient.mockReset());

describe("频道特效屏蔽接口", () => {
  it("读取五个子项及权益状态", async () => {
    mocks.apiClient.mockResolvedValue({ code: "SUCCESS", data: { effectBlocking: settings } });
    await expect(fetchEffectBlocking("token")).resolves.toEqual(settings);
  });
  it("总开关和子开关分别调用对应接口", async () => {
    mocks.apiClient.mockResolvedValueOnce({ code: "SUCCESS", data: { privilegeCode: "BLOCK_EFFECTS", enabled: false } });
    await setEffectBlocking("token", false);
    expect(mocks.apiClient).toHaveBeenCalledWith("/client/v1/member/setPrivilege", { method: "POST", token: "token", body: { privilegeCode: "BLOCK_EFFECTS", enabled: false } });
    mocks.apiClient.mockResolvedValueOnce({ code: "SUCCESS", data: settings });
    await expect(setEffectBlockingItem("token", "giftTrajectory", true)).resolves.toEqual(settings);
    expect(mocks.apiClient).toHaveBeenLastCalledWith("/client/v1/member/effect-blocking/item", { method: "POST", token: "token", body: { item: "giftTrajectory", blocked: true } });
  });
  it("接口报错或缺少子项时不采用不完整的状态", async () => {
    mocks.apiClient.mockResolvedValueOnce({ code: "FAIL", info: "当前等级未开通该特权" });
    await expect(setEffectBlockingItem("token", "giftBanner", true)).rejects.toThrow("当前等级未开通该特权");
    mocks.apiClient.mockResolvedValueOnce({ code: "SUCCESS", data: { effectBlocking: { ...settings, items: {} } } });
    await expect(fetchEffectBlocking("token")).rejects.toThrow("数据不完整");
  });
});
