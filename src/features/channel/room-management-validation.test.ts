import { describe, expect, it } from "vitest";
import { validateRoomManagementInput } from "./room-management-validation";

describe("房间管理输入校验", () => {
  it("校验密码和人数范围", () => {
    expect(validateRoomManagementInput("password", "abc")).toBeTruthy();
    expect(validateRoomManagementInput("password", "abc123")).toBeNull();
    expect(validateRoomManagementInput("capacity", "5", 10, 100)).toBeTruthy();
    expect(validateRoomManagementInput("capacity", "10", 10, 100)).toBeNull();
  });
  it("拒绝空房间名称", () => {
    expect(validateRoomManagementInput("name", "  ")).toBeTruthy();
  });
});
