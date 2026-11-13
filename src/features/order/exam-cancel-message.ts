import type { ExamRole } from "./exam-order-query";

export function examCancelMessage(role: ExamRole, status: string, total: number | string | undefined): string {
  const amount = Number(total);
  const value = Number.isFinite(amount) ? amount : 0;
  if (role === "EXAMINER") {
    return `确认拒单吗？拒单后本次考核取消，考生已支付的${value}钻石将全额退回考生账户`;
  }
  if (status === "ACCEPTED") {
    return `确认取消该考核订单吗？已支付的${value}钻石将全额退回您的钻石余额`;
  }
  return "确认取消该考核订单吗？";
}
