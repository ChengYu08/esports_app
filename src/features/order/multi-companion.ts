import type { OrderItemModel } from "./order.types";

/** 多陪订单必须在接单时选人，不沿用上一位主陪的名单。 */
export function requiresMultiCompanionTeam(
  order: Pick<OrderItemModel, "multiCompanion">,
): boolean {
  return order.multiCompanion === true;
}

/** 人数快照异常时阻止接单，不能把多陪订单降级为单陪。 */
export function multiCompanionNeedSelect(
  order: { multiCompanionCount?: number | null },
): number {
  const count = order.multiCompanionCount;
  if (count == null || !Number.isInteger(count) || count < 2) {
    throw new Error("订单一单多陪人数信息异常，请刷新后重试");
  }
  return count - 1;
}
