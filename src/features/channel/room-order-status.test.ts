import { describe, expect, it } from "vitest";
import { roomOrderPresentation } from "./room-order-status";

describe("代客下单消息状态", () => {
  const invite = { inviteId: "1", creatorUserId: "2", buyerUserId: "3", inviteStatus: "WAITING_CONFIRM", tradeStatus: "PENDING_PAY", serverTime: "2026-01-01T00:00:00Z", payDeadline: "2026-01-01T00:01:00Z", actions: ["PAY"] };
  it("使用服务端时间计算剩余时间并在到期后失效", () => {
    expect(roomOrderPresentation(invite, 10_000)).toMatchObject({ title: "订单待支付", remaining: 50, payable: true });
    expect(roomOrderPresentation(invite, 60_000)).toMatchObject({ title: "订单已失效", remaining: 0, payable: false });
  });
  it("已支付优先于过期时间", () => {
    expect(roomOrderPresentation({ ...invite, tradeStatus: "PAID" }, 90_000)).toMatchObject({ title: "订单已支付", payable: false });
  });
});
