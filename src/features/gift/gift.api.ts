import { apiClient } from "@/core/network/api-client";

export const MAX_GIFT_QUANTITY = 9999;
const DEFAULT_GIFT_QUANTITIES = [1, 10, 66, 520];

export type GiftAnimationSize = "SMALL" | "MEDIUM" | "LARGE";

export type ShopGift = {
  giftId: string;
  name: string;
  price: number;
  iconUrl?: string;
  iconAsset?: number;
  staticResourceUrl?: string;
  tagImageUrl?: string;
  mockAnimationSize?: GiftAnimationSize;
  roomBubbleEnabled?: boolean;
  memberExclusiveLabel?: string;
};

export type GiftCategory = { categoryId: string; name: string; gifts: ShopGift[] };
export type PrivateGiftShop = { enabled: boolean; categories: GiftCategory[]; quantities: number[] };

type GiftShopResponse = {
  enabled: boolean;
  quickQuantities?: number[];
  categories: {
    categoryId: string;
    name: string;
    visible?: boolean;
    gifts: (Omit<ShopGift, "price" | "iconAsset" | "mockAnimationSize"> & { price: string | number })[];
  }[];
};

type GiftSendResponse = {
  successCount: number;
  results: { orderId?: string; reason?: string }[];
};

type ApiEnvelope<T> = { code?: string; info?: string; data?: T };

function requireData<T>(response: ApiEnvelope<T>, fallback: string): T {
  if (response.code !== "SUCCESS" || response.data == null) {
    throw new Error(response.info || fallback);
  }
  return response.data;
}

export class GiftSendRejectedError extends Error {
  readonly insufficientBalance: boolean;

  constructor(message: string, readonly giftUnavailable = false) {
    super(message);
    this.insufficientBalance = message.includes("余额不足");
  }
}

export async function fetchPrivateGiftShop(token: string): Promise<PrivateGiftShop> {
  const response = await apiClient<ApiEnvelope<GiftShopResponse>>(
    "/client/v1/gift/shop?shopType=IM",
    { token },
  );
  const shop = requireData(response, "礼物加载失败");
  const categories: GiftCategory[] = [];
  for (const category of shop.enabled ? shop.categories : []) {
    if (category.visible === false) {
      continue;
    }
    const gifts = new Map<string, ShopGift>();
    for (const gift of category.gifts) {
      const price = Number(gift.price);
      if (Number.isSafeInteger(price) && price > 0 && !gifts.has(gift.giftId)) {
        gifts.set(gift.giftId, { ...gift, price });
      }
    }
    categories.push({ categoryId: category.categoryId, name: category.name, gifts: [...gifts.values()] });
  }
  const quantities = [...new Set((shop.quickQuantities ?? DEFAULT_GIFT_QUANTITIES).filter(
    (value) => Number.isInteger(value) && value >= 1 && value <= MAX_GIFT_QUANTITY,
  ))].slice(0, 5);
  return { enabled: shop.enabled, categories, quantities: quantities.length ? quantities : DEFAULT_GIFT_QUANTITIES };
}

export async function fetchGiftBalance(token: string): Promise<number> {
  const response = await apiClient<ApiEnvelope<{ diamondBalance: string | number }>>(
    "/client/v1/gift/wallet",
    { token },
  );
  const value = requireData(response, "钻石余额加载失败").diamondBalance;
  const balance = Number(value);
  if (value == null || value === "" || !Number.isFinite(balance)) {
    throw new Error("钻石余额加载失败");
  }
  return balance;
}

export async function sendPrivateGift(
  token: string,
  { giftId, receiverId, quantity, requestNo }: {
    giftId: string;
    receiverId: string;
    quantity: number;
    requestNo: string;
  },
): Promise<void> {
  const response = await apiClient<ApiEnvelope<GiftSendResponse>>("/client/v1/gift/send", {
    method: "POST",
    token,
    body: {
      action: { shopType: "IM", source: "IM_SESSION", giftId, receiverIds: [receiverId], quantity, requestNo },
    },
  });
  const result = requireData(response, "暂未确认送礼结果");
  if (result.successCount === 0 && result.results?.length === 1) {
    const reason = result.results[0].reason || "赠送失败，请重试";
    throw new GiftSendRejectedError(reason, /已下架|不可售|不可用/.test(reason));
  }
  if (result.successCount !== 1 || !result.results?.[0]?.orderId) {
    throw new Error("暂未确认送礼结果");
  }
}
