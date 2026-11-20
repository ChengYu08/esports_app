import { describe, expect, it } from "vitest";
import { checkDispatchPreview, resolveDispatchResult } from "./dispatch-draft";

describe("代客派单状态", () => {
  it("拒绝部分明细无效的报价", () => {
    expect(checkDispatchPreview({ quoteToken: "q", acceptedItemCount: 1, totalAmount: "5", itemResults: [{ clientItemId: "1", status: "REJECTED", error: { message: "不可下单" } }] })).toBe("不可下单");
  });
  it("结果处理中要求沿用请求重试", () => {
    expect(resolveDispatchResult({ outcome: "PROCESSING", error: null, result: null }).retry).toBe(true);
  });
  it("成功但缺少邀请不能当作完成", () => {
    expect(resolveDispatchResult({ outcome: "SUCCEEDED", error: null, result: null }).done).toBe(false);
  });
});
