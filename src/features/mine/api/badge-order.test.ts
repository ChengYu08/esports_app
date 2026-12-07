import { beforeEach, expect, it, vi } from "vitest";

const apiClient = vi.hoisted(() => vi.fn());
vi.mock("@/core/network/api-client", () => ({ apiClient }));
import { saveBadgeWearOrder } from "./backpack.api";

beforeEach(() => apiClient.mockReset());

it("按拖动顺序提交徽章背包记录 ID", async () => {
  apiClient.mockResolvedValue({ code: "SUCCESS" });
  await saveBadgeWearOrder(["12", "3"], "token");
  expect(apiClient).toHaveBeenCalledWith("/client/v1/propBackpack/badge/order", {
    method: "POST", token: "token", body: { backpackIds: ["12", "3"] },
  });
});

it("服务端拒绝过期顺序时提示保存失败", async () => {
  apiClient.mockResolvedValue({ code: "FAIL", info: "已佩戴徽章发生变化，请刷新后重试" });
  await expect(saveBadgeWearOrder(["12"], "token")).rejects.toThrow("已佩戴徽章发生变化");
});
