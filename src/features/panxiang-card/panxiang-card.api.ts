import { ApiError, apiClient } from "@/core/network/api-client";

export type CardId = string | number;
type Diamond = string | number | null;

export type PanxiangCard = {
  cardId: CardId;
  cardName: string;
  intro?: string | null;
  bgUrl?: string | null;
  textColor?: string | null;
  discountRate?: Diamond;
  discountText?: string | null;
  price?: Diamond;
  allowRecharge?: boolean;
  rechargeMin?: Diamond;
  onShelf?: string | number;
  clubId?: CardId;
  clubName?: string | null;
  userCardId?: CardId | null;
  cardNo?: string | null;
  balance?: Diamond;
  status?: string;
  invalidReason?: string | null;
  buyTime?: string | null;
};

export type PanxiangCardRecord = {
  id: CardId;
  type?: string;
  typeDesc?: string | null;
  bizOrderNo?: string | null;
  sourceInfo?: string | null;
  changeAmount?: Diamond;
  balanceAfter?: Diamond;
  createTime?: string | null;
};

type CardPage<T> = { records: T[]; total: number };
type Envelope<T> = { code?: string; info?: string; data?: T };

const CARD_PATH = "/client/v1/panxiangCard";
export const CARD_PAGE_SIZE = 20;
export const CARD_QUERY_KEY = ["panxiang-card"] as const;

async function request<T>(
  path: string,
  fallback: string,
  options: Parameters<typeof apiClient>[1] = {},
): Promise<T> {
  const response = await apiClient<Envelope<T>>(path, options);
  if (response.code !== "SUCCESS") {
    throw new ApiError(response.info || fallback, 200, response.code);
  }
  if (response.data === undefined) {
    throw new Error(fallback);
  }
  return response.data;
}

function normalizePage<T>(data: Partial<CardPage<T>> | null): CardPage<T> {
  const records = data?.records ?? [];
  return { records, total: Number(data?.total ?? records.length) || 0 };
}

export const panxiangCardApi = {
  async onSale(clubId: CardId, token?: string, signal?: AbortSignal) {
    const cards = await request<PanxiangCard[] | null>(
      `${CARD_PATH}/onSaleList?clubId=${encodeURIComponent(clubId)}`,
      "店存卡加载失败",
      { token, signal },
    );
    return cards ?? [];
  },
  async owned(clubId: CardId, token: string, signal?: AbortSignal) {
    const cards = await request<PanxiangCard[] | null>(
      `${CARD_PATH}/ownedList?clubId=${encodeURIComponent(clubId)}`,
      "持卡列表加载失败",
      { token, signal },
    );
    return cards ?? [];
  },
  async myPage(page: number, token: string, signal?: AbortSignal) {
    const data = await request<Partial<CardPage<PanxiangCard>> | null>(
      `${CARD_PATH}/myPage?page=${page}&pageSize=${CARD_PAGE_SIZE}`,
      "卡券加载失败",
      { token, signal },
    );
    return normalizePage(data);
  },
  detail(userCardId: CardId, token: string, signal?: AbortSignal) {
    return request<PanxiangCard>(
      `${CARD_PATH}/myDetail?userCardId=${encodeURIComponent(userCardId)}`,
      "卡详情加载失败",
      { token, signal },
    );
  },
  async records(userCardId: CardId, page: number, token: string, signal?: AbortSignal) {
    const data = await request<Partial<CardPage<PanxiangCardRecord>> | null>(
      `${CARD_PATH}/myRecordPage`,
      "卡明细加载失败",
      { method: "POST", token, signal, body: { action: { userCardId }, page, pageSize: CARD_PAGE_SIZE } },
    );
    return normalizePage(data);
  },
  purchase(cardId: CardId, token: string) {
    return request<PanxiangCard | null>(`${CARD_PATH}/purchase`, "购卡失败", {
      method: "POST",
      token,
      body: { action: { cardId } },
    });
  },
  recharge(userCardId: CardId, amount: number, token: string) {
    return request<PanxiangCard | null>(`${CARD_PATH}/recharge`, "续充失败", {
      method: "POST",
      token,
      body: { action: { userCardId, amount } },
    });
  },
  protocol(code: "panxiang_card_intro" | "panxiang_card_agreement", signal?: AbortSignal) {
    return request<{ content?: string; title?: string } | null>(
      "/client/v1/protocol/public/detail",
      "内容加载失败",
      { method: "POST", signal, body: { code } },
    );
  },
};

export function nextCardPage<T>(lastPage: CardPage<T>, pages: CardPage<T>[]) {
  const loaded = pages.reduce((count, page) => count + page.records.length, 0);
  return lastPage.records.length > 0 && loaded < lastPage.total ? pages.length + 1 : undefined;
}
