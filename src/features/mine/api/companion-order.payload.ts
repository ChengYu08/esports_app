import type { CompanionOrderContext, CompanionServiceOption } from "./companion-order.types";

export function buildCreateOrderAction(
  context: CompanionOrderContext,
  service: CompanionServiceOption,
  quantity: number,
  remark: string,
  surchargeAmount = 0,
) {
  const normalizedQuantity = Math.max(1, Math.floor(quantity));
  return {
    serviceUserId: context.serviceUserId,
    clubId: context.clubId,
    gameId: context.gameId,
    companionId: service.companionServiceId,
    price: service.price,
    quantity: normalizedQuantity,
    total: Math.round((service.price * normalizedQuantity + surchargeAmount) * 100) / 100,
    ...(surchargeAmount > 0 ? { surchargeAmount } : {}),
    ...(remark.trim() ? { remark: remark.trim() } : {}),
    buyerUserId: context.buyerUserId,
    orderType: "COMPANION" as const,
    orderSource: "USER" as const,
  };
}
