import { describe, expect, it } from "vitest";
import { buildExamOrderQuery } from "./exam-order-query";

describe("考核订单筛选", () => {
  it("考官仅查询已支付订单并按状态筛选", () => {
    expect(buildExamOrderQuery("EXAMINER", "accepted", 2)).toEqual({ page: 2, pageSize: 20, action: { orderType: "EXAM", examRole: "EXAMINER", paidOnly: true, orderStatus: "ACCEPTED" } });
  });
  it("已结束使用取消聚合状态", () => {
    expect(buildExamOrderQuery("EXAMINEE", "canceled", 1).action).toEqual({ orderType: "EXAM", examRole: "EXAMINEE", orderQryStatus: "CANCELED" });
  });
  it("考生待支付使用精确订单状态", () => {
    expect(buildExamOrderQuery("EXAMINEE", "pending", 1).action.orderStatus).toBe("PENDING_PAY");
  });
});
