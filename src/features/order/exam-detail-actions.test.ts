import { describe, expect, it } from "vitest";
import { examDetailActions } from "./exam-detail-actions";
describe("考核详情操作", () => {
  it("按考生订单状态提供操作", () => {
    expect(examDetailActions("EXAMINEE", "PENDING_PAY")).toEqual(["cancel", "pay"]);
    expect(examDetailActions("EXAMINEE", "COMPLETED")).toEqual(["review"]);
    expect(examDetailActions("EXAMINEE", "CANCELLED")).toEqual([]);
  });
  it("按考官订单状态提供操作", () => {
    expect(examDetailActions("EXAMINER", "ACCEPTED")).toEqual(["reject", "chat", "start"]);
    expect(examDetailActions("EXAMINER", "IN_SERVICE")).toEqual(["chat", "complete"]);
    expect(examDetailActions("EXAMINER", "COMPLETED")).toEqual(["chat"]);
  });
});
