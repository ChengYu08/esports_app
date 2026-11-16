import { describe, expect, it } from "vitest";
import { examCancelMessage } from "./exam-cancel-message";

describe("考核取消提示", () => {
  it("待支付考生不显示退款承诺", () => {
    expect(examCancelMessage("EXAMINEE", "PENDING_PAY", 400)).toBe("确认取消该考核订单吗？");
  });
  it("已支付考生提示退回本人余额", () => {
    expect(examCancelMessage("EXAMINEE", "ACCEPTED", 400)).toContain("400钻石将全额退回您的钻石余额");
  });
  it("考官拒单提示退回考生账户", () => {
    expect(examCancelMessage("EXAMINER", "ACCEPTED", 400)).toContain("400钻石将全额退回考生账户");
  });
});
