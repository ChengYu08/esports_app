import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchMemberPrivileges, saveMemberPrivilege } from "./member.api";

const mocks = vi.hoisted(() => ({ apiClient: vi.fn() }));
vi.mock("@/core/network/api-client", () => ({ apiClient: mocks.apiClient }));

describe("会员特权设置", () => {
  beforeEach(() => { mocks.apiClient.mockReset(); });

  it("读取当前用户可用特权", async () => {
    mocks.apiClient.mockResolvedValue({ code: "SUCCESS", data: { privileges: [{ privilegeCode: "NICKNAME_COLOR", enabled: true }] } });
    await expect(fetchMemberPrivileges("token")).resolves.toEqual([{ privilegeCode: "NICKNAME_COLOR", enabled: true }]);
    expect(mocks.apiClient).toHaveBeenCalledWith("/client/v1/member/getPrivileges", { token: "token", signal: undefined });
  });

  it.each(["NICKNAME_COLOR", "WEALTH_INVISIBLE"] as const)("提交 %s 开关并使用服务端结果", async (code) => {
    mocks.apiClient.mockResolvedValue({ code: "SUCCESS", data: { privilegeCode: code, enabled: true } });
    await expect(saveMemberPrivilege("token", code, true)).resolves.toEqual({ privilegeCode: code, enabled: true });
    expect(mocks.apiClient).toHaveBeenCalledWith("/client/v1/member/setPrivilege", { method: "POST", token: "token", body: { privilegeCode: code, enabled: true } });
  });

  it("保存失败或返回不匹配时抛错", async () => {
    mocks.apiClient.mockResolvedValueOnce({ code: "FAIL", info: "当前等级未开通该特权" });
    await expect(saveMemberPrivilege("token", "NICKNAME_COLOR", true)).rejects.toThrow("当前等级未开通该特权");
    mocks.apiClient.mockResolvedValueOnce({ code: "SUCCESS", data: { privilegeCode: "WEALTH_INVISIBLE", enabled: true } });
    await expect(saveMemberPrivilege("token", "NICKNAME_COLOR", true)).rejects.toThrow("保存结果不完整");
  });
});
