import { apiClient } from "@/core/network/api-client";
import { isUserBlacklisted } from "@/features/mine/blacklist";
import type { CardId } from "@/features/panxiang-card/panxiang-card.api";
import type { CardPayment } from "@/features/panxiang-card/panxiang-card";
import { StarNotEnoughError } from "@/features/match/api/match.api";
import { buildCreateOrderAction } from "./companion-order.payload";
import type { CompanionOrderContext, CompanionServiceOption } from "./companion-order.types";

export { buildCreateOrderAction } from "./companion-order.payload";
export type { CompanionOrderContext, CompanionServiceOption } from "./companion-order.types";

type ApiEnvelope<T> = { code?: string; info?: string; data?: T };

export type CreatedOrder = {
  orderId: number;
  orderNo?: string;
  totalPrice?: number | string;
  realPayAmount?: number | string | null;
  cardDeductAmount?: number | string | null;
};

export type PendingCompanionPayment = {
  orderId: number;
  total: number;
  originalTotal?: number;
  card?: CardPayment;
};

type ApiService = {
  companionServiceId?: number;
  clubGameServiceName?: string;
  price?: number | string;
  status?: number;
};

function requireSuccess<T>(response: ApiEnvelope<T>, fallback: string): T {
  if (response.code !== "SUCCESS" || response.data === undefined) {
    throw new Error(response.info || fallback);
  }
  return response.data;
}

function requireVoidSuccess(response: ApiEnvelope<unknown>, fallback: string) {
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || fallback);
  }
}

export async function fetchCompanionServices(
  context: Pick<CompanionOrderContext, "clubId" | "serviceUserId" | "gameLevelId">,
  token: string,
): Promise<CompanionServiceOption[]> {
  const response = await apiClient<ApiEnvelope<ApiService[]>>(
    "/client/v1/companion/public/companion/getCompanionGameServiceList",
    {
      method: "POST",
      token,
      body: {
        clubId: context.clubId,
        companionUserId: context.serviceUserId,
        gameLevelId: context.gameLevelId,
      },
    },
  );
  return requireSuccess(response, "服务列表加载失败")
    .filter((item) => item.status !== 0 && item.companionServiceId !== undefined)
    .map((item) => ({
      companionServiceId: item.companionServiceId as number,
      name: item.clubGameServiceName || `服务${item.companionServiceId}`,
      price: Number(item.price) || 0,
    }));
}

export async function createCompanionOrder(
  action: ReturnType<typeof buildCreateOrderAction> & { userCardId?: CardId },
  token: string,
): Promise<CreatedOrder> {
  if (await isUserBlacklisted(action.serviceUserId)) {
    throw new Error("该用户已在黑名单中，无法下单");
  }

  const response = await apiClient<ApiEnvelope<CreatedOrder>>("/client/v1/order/create", {
    method: "POST",
    token,
    body: { action },
    // 未实名时由 CompanionOrderSheet 弹窗「去实名」按钮引导，不走全局自动跳转
    suppressRealNameRedirect: true,
  });
  return requireSuccess(response, "创建订单失败");
}

export async function fetchStarBalance(token: string): Promise<number> {
  const response = await apiClient<ApiEnvelope<{ starBalance?: number | string }>>(
    "/client/v1/pay/starBalance",
    { method: "POST", token, body: {} },
  );
  return Number(requireSuccess(response, "钻石余额查询失败").starBalance) || 0;
}

export async function payCompanionOrder(orderId: number, token: string): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>("/client/v1/order/pay", {
    method: "POST",
    token,
    body: { action: { orderId } },
  });
  if (response.code === "STAR_NOT_ENOUGH") {
    throw new StarNotEnoughError(response.info);
  }
  requireVoidSuccess(response, "支付失败");
}
