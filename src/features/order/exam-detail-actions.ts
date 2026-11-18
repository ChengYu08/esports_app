import type { ExamRole } from "./exam-order-query";

export type ExamDetailAction = "cancel" | "pay" | "chat" | "reject" | "start" | "complete" | "review";
export function examDetailActions(role: ExamRole, status: string): ExamDetailAction[] {
  if (role === "EXAMINEE") {
    switch (status) {
      case "PENDING_PAY": return ["cancel", "pay"];
      case "ACCEPTED": return ["cancel", "chat"];
      case "IN_SERVICE": return ["chat"];
      case "COMPLETED": return ["review"];
      default: return [];
    }
  }
  switch (status) {
    case "ACCEPTED": return ["reject", "chat", "start"];
    case "IN_SERVICE": return ["chat", "complete"];
    case "COMPLETED": return ["chat"];
    default: return [];
  }
}
