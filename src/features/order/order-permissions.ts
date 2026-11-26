import type { OrderItemModel } from "./order.types";

/** 订单接单侧只有当前主陪可以操作。 */
export function isCurrentReceiver(
  order: Pick<OrderItemModel, "receiverUserId">,
  currentUserId: string | undefined,
) {
  return Boolean(currentUserId && currentUserId !== "0" && order.receiverUserId === currentUserId);
}

export function canRunOrderAction(
  order: Pick<OrderItemModel, "receiverUserId" | "scope">,
  currentUserId: string | undefined,
  scope = order.scope,
) {
  return scope !== "accept" || isCurrentReceiver(order, currentUserId);
}
