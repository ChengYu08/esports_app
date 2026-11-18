import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/core/network/api-client";
import { clubApplyRequest } from "./club-apply.api";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
const request = vi.mocked(apiClient);
beforeEach(() => vi.resetAllMocks());

describe("俱乐部入驻接口", () => {
  it("无申请时保留 null，不误判为加载失败", async () => {
    request.mockResolvedValue({ code: "SUCCESS", data: null });
    await expect(clubApplyRequest("token", "overview")).resolves.toBeNull();
    expect(request).toHaveBeenCalledWith("/client/v1/clubApply/overview", { token: "token", method: "GET", body: undefined });
  });
  it("重提保留版本及幂等键并走认证 POST", async () => {
    const body = { applyId: "123", version: 2, idempotencyKey: "stable-key" };
    request.mockResolvedValue({ code: "SUCCESS", data: { applyId: "123", auditStatus: 1 } });
    await expect(clubApplyRequest("token", "resubmit", body)).resolves.toEqual({ applyId: "123", auditStatus: 1 });
    expect(request).toHaveBeenCalledWith("/client/v1/clubApply/resubmit", { token: "token", method: "POST", body });
  });
  it("HTTP 成功但业务失败时向页面抛出原因", async () => {
    request.mockResolvedValue({ code: "FAILED", info: "申请版本已更新" });
    await expect(clubApplyRequest("token", "resubmit", {})).rejects.toThrow("申请版本已更新");
  });
});
