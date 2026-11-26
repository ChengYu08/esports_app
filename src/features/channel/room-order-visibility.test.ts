import { describe, expect, it } from "vitest";
import type { ChannelOrderInvite } from "./api/channel.api";
import { canViewRoomOrder, isDesignatedOrderCompanion } from "./room-order-visibility";

const invite: ChannelOrderInvite = {
  inviteId: "1", creatorUserId: "2", buyerUserId: "3", dispatchType: "DESIGNATED",
  items: [{ itemId: "4", companionUserId: "5", displayName: "服务", unitName: "小时", quantity: 1, itemTotal: "10" }],
};

describe("房间代客订单可见性", () => {
  it("发单人、付款人和指定陪玩可见，其他成员不可见", () => {
    expect(["2", "3", "5"].map((id) => canViewRoomOrder(invite, id))).toEqual([true, true, true]);
    expect(canViewRoomOrder(invite, "6")).toBe(false);
  });
  it("匹配单不会因为明细中包含用户而赋予指定陪玩权限", () => {
    expect(isDesignatedOrderCompanion({ ...invite, dispatchType: "MATCH" }, "5")).toBe(false);
  });
});
