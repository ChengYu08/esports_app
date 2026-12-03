import { apiClient } from "@/core/network/api-client";

export const MAX_GIFT_QUANTITY = 9999;
const DEFAULT_GIFT_QUANTITIES = [1, 10, 66, 520];
const GIFT_UNAVAILABLE_REASON = /已下架|不可售|不可用|礼物当前未在此商店展示|礼物尚未配置有效售价|礼物不存在|当前礼物不支持购买/;

export type GiftAnimationSize = "SMALL" | "MEDIUM" | "LARGE";
export type GiftShopType = "IM" | "ROOM";
export type GiftOrderSource = "IM_SESSION" | "PERSONAL_HOME" | "ROOM_BAR" | "ROOM_MEMBER_CARD";
export type WalletCurrency = "diamond" | "bamboo";
export const GIFT_WALLET_QUERY = ["gift", "wallet"] as const;

export type ShopGift = {
  giftId: string;
  name: string;
  price: number;
  iconUrl?: string;
  staticResourceUrl?: string;
  mobileAnimationUrl?: string;
  animationSize?: GiftAnimationSize;
  tagImageUrl?: string;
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
    gifts: (Omit<ShopGift, "price"> & { price: string | number })[];
  }[];
};

type GiftSendResponse = {
  successCount: number;
  results: {
    receiverId?: string | number;
    orderId?: string;
    status?: string;
    reasonCode?: string;
    reason?: string;
  }[];
};

export type RoomGiftRecipient = { userId: string; nickname: string; avatar?: string };
export type RoomGiftOrder = {
  id: string;
  sender: RoomGiftRecipient;
  recipients: RoomGiftRecipient[];
  gift: ShopGift;
  quantity: number;
  sentAt: number;
};
export type GiftReceipt = {
  id: string;
  sender: RoomGiftRecipient;
  gift: ShopGift;
  quantity: number;
  sentAt: number;
  source: string;
  value?: number;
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

  constructor(message: string, readonly giftUnavailable = false, readonly leftRecipientIds: string[] = []) {
    super(message);
    this.insufficientBalance = message.includes("余额不足");
  }
}

/** 保留原有 Map 读取方式，同时携带多人部分失败中的明确离房人员。 */
export type GiftSendResult = Map<string, string | undefined> & { leftRecipientIds?: string[] };

export async function fetchGiftShop(token: string, shopType: GiftShopType, signal?: AbortSignal): Promise<PrivateGiftShop> {
  const response = await apiClient<ApiEnvelope<GiftShopResponse>>(
    `/client/v1/gift/shop?shopType=${shopType}`,
    { token, signal },
  );
  const shop = requireData(response, "礼物加载失败");
  const categories: GiftCategory[] = [];
  for (const category of shop.enabled ? shop.categories ?? [] : []) {
    if (category.visible === false) {
      continue;
    }
    const gifts = new Map<string, ShopGift>();
    for (const gift of category.gifts ?? []) {
      const price = Number(gift.price);
      const giftId = String(gift.giftId ?? "");
      if (giftId && Number.isSafeInteger(price) && price > 0 && !gifts.has(giftId)) {
        gifts.set(giftId, { ...gift, giftId, price, iconUrl: gift.iconUrl || gift.staticResourceUrl });
      }
    }
    categories.push({ categoryId: String(category.categoryId), name: category.name, gifts: [...gifts.values()] });
  }
  const quantities = [...new Set((shop.quickQuantities ?? DEFAULT_GIFT_QUANTITIES).map(Number).filter(
    (value) => Number.isInteger(value) && value >= 1 && value <= MAX_GIFT_QUANTITY,
  ))].slice(0, 5);
  return { enabled: shop.enabled, categories, quantities: quantities.length ? quantities : DEFAULT_GIFT_QUANTITIES };
}

export function fetchPrivateGiftShop(token: string, signal?: AbortSignal) {
  return fetchGiftShop(token, "IM", signal);
}

type Numeric = string | number;
export type GiftWallet = {
  diamondBalance: number;
  bambooBalance: number;
  availableBamboo: number;
  pendingBamboo: number;
  realNameVerified: boolean;
};

function giftNumber(value: Numeric | null | undefined) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export async function fetchGiftWallet(token: string, signal?: AbortSignal): Promise<GiftWallet> {
  const response = await apiClient<ApiEnvelope<{
    diamondBalance: Numeric; bambooBalance?: Numeric; availableBamboo?: Numeric; pendingBamboo?: Numeric; realNameVerified?: boolean;
  }>>(
    "/client/v1/gift/wallet",
    { token, signal },
  );
  const wallet = requireData(response, "礼物钱包加载失败");
  const value = wallet.diamondBalance;
  const balance = Number(value);
  if (value == null || value === "" || !Number.isFinite(balance)) {
    throw new Error("钻石余额加载失败");
  }
  return {
    diamondBalance: balance,
    bambooBalance: giftNumber(wallet.bambooBalance),
    availableBamboo: giftNumber(wallet.availableBamboo),
    pendingBamboo: giftNumber(wallet.pendingBamboo),
    realNameVerified: wallet.realNameVerified === true,
  };
}

export async function fetchGiftBalance(token: string, signal?: AbortSignal) {
  return (await fetchGiftWallet(token, signal)).diamondBalance;
}

type GiftAction = { giftId: string; quantity: number; requestNo: string };
type SendGiftAction = GiftAction & {
  shopType: GiftShopType;
  source: GiftOrderSource;
  receiverIds: string[];
  roomId?: string;
};

export async function sendGift(token: string, action: SendGiftAction) {
  const response = await apiClient<ApiEnvelope<GiftSendResponse>>("/client/v1/gift/send", {
    method: "POST",
    token,
    body: { action },
  });
  if (response.code !== "SUCCESS" && response.info
    && (response.info.includes("余额不足") || GIFT_UNAVAILABLE_REASON.test(response.info))) {
    throw new GiftSendRejectedError(response.info, GIFT_UNAVAILABLE_REASON.test(response.info));
  }
  const result = requireData(response, "暂未确认送礼结果");
  const leftRecipientIds = action.shopType === "ROOM" ? [...new Set((result.results ?? []).flatMap((item) => {
    const id = String(item.receiverId ?? "");
    const left = item.reasonCode === "RECEIVER_LEFT_ROOM"
      || (!item.reasonCode && /(?:收礼人|用户|赠送对象)已离开房间/.test(item.reason ?? ""));
    return action.receiverIds.includes(id) && left && !item.orderId && item.status?.toUpperCase() === "FAILED" ? [id] : [];
  }))] : [];
  if (result.successCount === 0 && result.results?.length) {
    const reason = result.results.find((item) => item.reason)?.reason || "赠送失败，请重试";
    throw new GiftSendRejectedError(reason, GIFT_UNAVAILABLE_REASON.test(reason), leftRecipientIds);
  }
  const sent: GiftSendResult = new Map((result.results ?? []).flatMap((item) => {
    const status = item.status?.toUpperCase();
    const receiverId = item.receiverId == null && action.receiverIds.length === 1 ? action.receiverIds[0] : String(item.receiverId);
    return action.receiverIds.includes(receiverId) && status !== "FAILED" && status !== "REFUNDED"
      && (item.orderId || status === "CREATED" || status === "SETTLED") ? [[receiverId, item.orderId] as const] : [];
  }));
  if (!sent.size || sent.size !== result.successCount) {
    throw new Error("暂未确认送礼结果");
  }
  if (leftRecipientIds.length) {
    sent.leftRecipientIds = leftRecipientIds;
  }
  return sent;
}

export async function sendPrivateGift(
  token: string,
  { receiverId, source = "IM_SESSION", ...action }: GiftAction & { receiverId: string; source?: "IM_SESSION" | "PERSONAL_HOME" },
) {
  const sent = await sendGift(token, { ...action, shopType: "IM", source, receiverIds: [receiverId] });
  return sent.get(receiverId);
}

export function roomGiftMessageId(requestNo: string) {
  return `gift-room-${requestNo}`;
}

type GiftPage<T> = { total?: Numeric; records?: T[] };
export function nextGiftPage<T>(last: GiftPage<T>, pages: GiftPage<T>[]) {
  const loaded = pages.reduce((count, page) => count + (page.records?.length ?? 0), 0);
  return last.records?.length && loaded < giftNumber(last.total) ? pages.length + 1 : undefined;
}

const GIFT_PAGE_SIZE = 20;
async function fetchGiftPage<T>(
  token: string, path: string, page: number, action: object, signal?: AbortSignal,
) {
  const result = await apiClient<ApiEnvelope<GiftPage<T>>>(path, {
    method: "POST", token, signal, body: { page, pageSize: GIFT_PAGE_SIZE, action },
  });
  return requireData(result, "明细加载失败");
}

type RawGiftWallItem = {
  giftId: Numeric;
  name: string;
  iconUrl?: string;
  lit?: boolean;
  receivedCount?: Numeric;
  firstReceivedAt?: string;
  giftValue?: Numeric;
};

type GiftWall = { litGiftCount: number; totalGiftCount: number; selfView: boolean; gifts: ReturnType<typeof mapWallGift>[] };

function mapWallGift(item: RawGiftWallItem) {
  const gift: ShopGift = {
    giftId: String(item.giftId), name: item.name, iconUrl: item.iconUrl, price: giftNumber(item.giftValue),
  };
  return {
    gift, lit: item.lit === true, quantity: giftNumber(item.receivedCount),
    firstLitAt: item.firstReceivedAt ? giftTimestamp(item.firstReceivedAt) : undefined,
  };
}

function giftTimestamp(value: string) {
  return new Date(value.replace(" ", "T")).getTime();
}

export async function fetchGiftWall(userId: string, token?: string | null, signal?: AbortSignal): Promise<GiftWall> {
  const payload = await apiClient<ApiEnvelope<{
    gifts?: RawGiftWallItem[]; litGiftCount?: Numeric; totalGiftCount?: Numeric; selfView?: boolean;
  }>>(`/client/v1/gift/wall/${encodeURIComponent(userId)}`, { token: token ?? undefined, signal });
  const wall = requireData(payload, "礼物墙加载失败");
  const gifts = (wall.gifts ?? []).map(mapWallGift);
  return {
    gifts,
    litGiftCount: giftNumber(wall.litGiftCount),
    totalGiftCount: giftNumber(wall.totalGiftCount),
    selfView: wall.selfView === true,
  };
}

export async function fetchGiftWallDetail(userId: string, giftId: string, token?: string | null, signal?: AbortSignal) {
  const result = await apiClient<ApiEnvelope<RawGiftWallItem>>(
    `/client/v1/gift/wall/${encodeURIComponent(userId)}/gift/${encodeURIComponent(giftId)}`,
    { token: token ?? undefined, signal },
  );
  return mapWallGift(requireData(result, "礼物详情加载失败"));
}

type RawGiftRecord = {
  senderId: Numeric;
  senderNickname?: string;
  senderAvatar?: string;
  giftId: Numeric;
  giftName: string;
  iconUrl?: string;
  quantity: number;
  sentAt: string;
};
function mapGiftRecord(item: RawGiftRecord, page: number, index: number) {
  return {
    id: `${page}:${index}:${item.senderId}:${item.giftId}:${item.sentAt}`,
    sender: { userId: String(item.senderId), nickname: item.senderNickname || "匿名用户", avatar: item.senderAvatar },
    gift: { giftId: String(item.giftId), name: item.giftName, price: 0, iconUrl: item.iconUrl },
    quantity: Number(item.quantity),
    sentAt: giftTimestamp(item.sentAt),
  };
}

export async function fetchGiftReceipts(token: string, page: number, signal?: AbortSignal): Promise<GiftPage<GiftReceipt>> {
  const result = await fetchGiftPage<RawGiftRecord & { scene?: string; sceneDescription?: string | null; diamondValue?: Numeric }>(
    token, "/client/v1/gift/wall/received/page", page, {}, signal,
  );
  const sceneNames: Record<string, string> = { IM_PRIVATE: "私聊", IM_SESSION: "私聊", PERSONAL_HOME: "个人主页", VOICE_ROOM: "语聊房", GIFT_MALL: "礼物商城" };
  return {
    total: result.total,
    records: (result.records ?? []).map((item, index) => ({
      ...mapGiftRecord(item, page, index), value: giftNumber(item.diamondValue),
      source: item.sceneDescription?.trim() || sceneNames[item.scene ?? ""] || "礼物",
    })),
  };
}

export async function fetchRoomGiftRecords(token: string, roomId: string, page: number, signal?: AbortSignal): Promise<GiftPage<RoomGiftOrder>> {
  const result = await fetchGiftPage<RawGiftRecord & {
    receivers?: { userId: Numeric; nickname?: string; avatarUrl?: string }[];
  }>(token, "/client/v1/gift/room/send-record/page", page, { roomId }, signal);
  return {
    total: result.total,
    records: (result.records ?? []).map((item, index) => ({
      ...mapGiftRecord(item, page, index),
      recipients: (item.receivers ?? []).map((receiver) => ({
        userId: String(receiver.userId), nickname: receiver.nickname || String(receiver.userId), avatar: receiver.avatarUrl,
      })),
    })),
  };
}

type GiftWalletDetail = {
  time: string;
  direction: "INCOME" | "EXPENSE";
  type: string;
  typeLabel?: string;
  sourceInfo?: string;
  orderNo?: string;
  amountChange: Numeric;
};
type WalletLedgerRecord = {
  createTime?: string;
  transactionType?: string;
  transactionTypeDesc?: string;
  sourceDescription?: string | null;
  remark?: string | null;
  relatedOrderNo?: string | null;
  amount?: Numeric | null;
};

export async function fetchGiftWalletDetails(
  token: string, currency: "DIAMOND" | "BAMBOO", direction: "ALL" | "INCOME" | "EXPENSE", page: number, signal?: AbortSignal,
): Promise<GiftPage<GiftWalletDetail>> {
  // 与 PC 使用同一组流水接口，保留服务端的来源、收支筛选和分页口径。
  const path = currency === "BAMBOO"
    ? "/client/v1/companion/wallet/detail/page"
    : "/client/v1/pay/chargeRecords";
  const result = await fetchGiftPage<WalletLedgerRecord>(
    token, path, page, { direction }, signal,
  );
  return {
    total: result.total,
    records: (result.records ?? []).map((entry) => ({
      time: entry.createTime ?? "",
      direction: Number(entry.amount) < 0 ? "EXPENSE" : "INCOME",
      type: entry.transactionType ?? "",
      typeLabel: entry.transactionTypeDesc,
      sourceInfo: entry.sourceDescription?.trim() || entry.remark?.trim() || undefined,
      orderNo: entry.relatedOrderNo?.trim() || undefined,
      amountChange: entry.amount ?? 0,
    })),
  };
}

type GiftExchangeResponse = {
  bambooAmount: Numeric; diamondAmount: Numeric; exchangeTime?: string; canExchange: boolean; blockReason?: string;
  blockReasonCode?: string;
};

export async function exchangeGiftBamboo(token: string, bambooAmount: number, preview = false) {
  const endpoint = preview ? "/client/v1/gift/wallet/exchange/preview" : "/client/v1/gift/wallet/exchange";
  const response = await apiClient<ApiEnvelope<GiftExchangeResponse>>(endpoint, {
    method: "POST", token, body: { action: { bambooAmount } },
  });
  return requireData(response, preview ? "兑换预览失败" : "兑换失败");
}
