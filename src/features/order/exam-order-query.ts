export type ExamRole = "EXAMINEE" | "EXAMINER";
export type ExamOrderFilter = "all" | "pending" | "accepted" | "service" | "completed" | "canceled";

/** 考官只查看已支付订单，取消筛选使用后端聚合状态。 */
export function buildExamOrderQuery(role: ExamRole, filter: ExamOrderFilter, page: number) {
  const action: Record<string, string | boolean> = { orderType: "EXAM", examRole: role };
  if (role === "EXAMINER") {
    action.paidOnly = true;
  }
  const status = { pending: "PENDING_PAY", accepted: "ACCEPTED", service: "IN_SERVICE", completed: "COMPLETED" } as const;
  if (filter === "canceled") {
    action.orderQryStatus = "CANCELED";
  } else if (filter !== "all") {
    action.orderStatus = status[filter];
  }
  return { page, pageSize: 20, action };
}
