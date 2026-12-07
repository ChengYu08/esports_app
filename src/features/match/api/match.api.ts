import { apiClient } from "@/core/network/api-client";

import type {
  MatchClub,
  MatchGame,
  MatchLevel,
  MatchMode,
  MatchService,
  PublishQuickMatchPayload,
  QuickMatchAuditionRoom,
  QuickMatchCreatedOrder,
  QuickMatchCreatedOrders,
  QuickMatchGrabItem,
  QuickMatchPayable,
  QuickMatchPaymentPreview,
  QuickMatchPublishResult,
  QuickMatchRequestDetail,
} from "./match.types";

type ApiEnvelope<T> = { success?: boolean; code?: string; info?: string; data?: T };

type ApiGame = {
  id: number | string;
  gameName?: string;
  iconUrl?: string;
  gameCategory?: number;
};

type ApiClub = {
  id: number | string;
  clubName?: string;
  logoUrl?: string;
  memberCount?: number;
};

type ApiMode = {
  id: number | string;
  modeName?: string;
};

type ApiLevel = {
  id: number | string;
  levelName?: string;
};

type ApiService = {
  id: number | string;
  serviceName?: string;
  malePrice?: number | string;
  femalePrice?: number | string;
  billingUnitName?: string;
  supportMultiCompanion?: boolean;
  companionPreferenceDisplay?: number | null;
};

type ApiGrab = {
  id: number | string;
  requestNo?: string;
  companionUserId?: number | string;
  companionServiceId?: number | string;
  unitPrice?: number | string;
  nickname?: string;
  headImage?: string;
  sex?: number | string;
  grabStatus?: string;
  remark?: string;
  clubId?: number | string;
};

type ApiRequestDetail = {
  requestNo?: string;
  memberOrder?: boolean;
  clubId?: number | string;
  gameId?: number | string;
  gameModeId?: number | string;
  gameLevelId?: number | string;
  gameServiceId?: number | string;
  gameName?: string;
  modeName?: string;
  levelName?: string;
  serviceName?: string;
  billingUnitName?: string;
  genderRequirement?: number;
  quantity?: number;
  maleUnitPrice?: number | string;
  femaleUnitPrice?: number | string;
  needVoice?: boolean;
  companionPreference?: 1 | 2 | null;
  roomId?: number | string | null;
  roomVersion?: number | string | null;
  remark?: string;
  status?: string;
  expireTime?: string;
  createTime?: string;
  surchargeAmount?: number | string;
  publishType?: string;
  buyerUserId?: number | string;
  buyerNickname?: string;
  dispatcherUserId?: number | string;
  /** 以下为活动需求新增字段，普通需求不输出 */
  publishSource?: string;
  activityId?: number | string;
  activityCode?: string;
  activityType?: string;
  cardItems?: { label?: string; value?: { text?: string } }[];
  discountAmount?: number | string;
  realPayAmount?: number | string;
  maxSelectableCount?: number | string;
};

type ApiPayable = {
  requestNo?: string;
  orders?: { orderId: string | number; companionUserId?: string | number; companionNickname?: string; companionAvatar?: string; gameName?: string; gameModeName?: string; gameLevelName?: string; serviceName?: string; quantity?: number; billingUnitName?: string; totalPrice?: number | string; realPayAmount?: number | string }[];
  orderCount?: number;
  totalPrice?: number | string;
  discountAmount?: number | string;
  realPayAmount?: number | string;
};

type ApiPaymentMethodItem = {
  code?: string;
  name?: string;
  balance?: number | string;
  discountAmount?: number | string;
  payableAmount?: number | string;
  selected?: boolean;
  userCardId?: number | string | null;
  cardName?: string | null;
  bgUrl?: string | null;
  textColor?: string | null;
  discountText?: string | null;
};

type ApiPaymentPreview = {
  totalPrice?: number | string;
  paymentMethods?: ApiPaymentMethodItem[];
};

/** 服务端余额不足错误：按 code 精确判定，供支付流程引导充值 */
export class StarNotEnoughError extends Error {
  constructor(message?: string) {
    super(message || "钻石余额不足");
    this.name = "StarNotEnoughError";
  }
}

type ApiCreatedOrder = {
  orderId?: number | string;
  serviceUserId?: number | string;
};

type ApiCreatedOrders = {
  totalPrice?: number | string;
  discountAmount?: number | string;
  realPayAmount?: number | string;
  orders?: ApiCreatedOrder[];
};

function requireSuccess<T>(response: ApiEnvelope<T>, fallback: string): T {
  if (response.code !== "SUCCESS" || response.data === undefined) {
    throw new Error(response.info || fallback);
  }
  return response.data;
}

function requireVoidSuccess(response: ApiEnvelope<unknown>, fallback: string): void {
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || fallback);
  }
}

function toNumber(value: number | string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toOptionalString(value: number | string | null | undefined): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  return String(value);
}

/** trim 后为空串的字符串视为缺省（活动字段普通需求不输出） */
function toTrimmedOptional(value: string | null | undefined): string | undefined {
  const trimmed = (value || "").trim();
  return trimmed === "" ? undefined : trimmed;
}

/** 活动卡逐行文案映射；label/value.text 均 trim，整行全空的丢弃 */
function mapCardItems(
  items: ApiRequestDetail["cardItems"],
): QuickMatchRequestDetail["cardItems"] {
  const mapped: NonNullable<QuickMatchRequestDetail["cardItems"]> = [];
  for (const item of items ?? []) {
    const label = (item?.label || "").trim();
    const text = (item?.value?.text || "").trim();
    if (!label && !text) {
      continue;
    }
    mapped.push({ label, value: { text } });
  }
  return mapped;
}

/** 金额类字段：缺省（null/undefined）不输出；存在但非法兜底 0 */
function toOptionalNumber(value: number | string | null | undefined): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  return toNumber(value);
}

function mapRequestDetail(item: ApiRequestDetail | null | undefined): QuickMatchRequestDetail | null {
  if (!item?.requestNo) return null;
  return {
    requestNo: String(item.requestNo),
    memberOrder: item.memberOrder,
    clubId: toOptionalString(item.clubId),
    gameId: toOptionalString(item.gameId),
    gameModeId: toOptionalString(item.gameModeId),
    gameLevelId: toOptionalString(item.gameLevelId),
    gameServiceId: toOptionalString(item.gameServiceId),
    gameName: item.gameName,
    modeName: item.modeName,
    levelName: item.levelName,
    serviceName: item.serviceName,
    billingUnitName: item.billingUnitName,
    genderRequirement: item.genderRequirement,
    quantity: item.quantity,
    needVoice: Boolean(item.needVoice),
    companionPreference: item.companionPreference ?? null,
    roomId: item.roomId == null ? null : String(item.roomId),
    roomVersion: item.roomVersion == null ? null : String(item.roomVersion),
    remark: item.remark,
    status: item.status,
    expireTime: item.expireTime,
    createTime: item.createTime,
    surchargeAmount: toOptionalNumber(item.surchargeAmount),
    maleUnitPrice: toOptionalNumber(item.maleUnitPrice),
    femaleUnitPrice: toOptionalNumber(item.femaleUnitPrice),
    publishType: item.publishType,
    buyerUserId: toOptionalString(item.buyerUserId),
    buyerNickname: item.buyerNickname,
    dispatcherUserId: toOptionalString(item.dispatcherUserId),
    // 活动字段：普通需求不输出（undefined），活动需求透传
    publishSource: toTrimmedOptional(item.publishSource),
    activityId: toOptionalString(item.activityId),
    activityCode: toTrimmedOptional(item.activityCode),
    activityType: toTrimmedOptional(item.activityType),
    cardItems: mapCardItems(item.cardItems),
    discountAmount: toOptionalNumber(item.discountAmount),
    realPayAmount: toOptionalNumber(item.realPayAmount),
    maxSelectableCount: toOptionalNumber(item.maxSelectableCount),
  };
}

function mapGrabItem(item: ApiGrab): QuickMatchGrabItem {
  const sexNum = Number(item.sex);
  const sex: 0 | 1 | 2 = sexNum === 1 || sexNum === 2 ? sexNum : 0;
  return {
    id: String(item.id),
    requestNo: item.requestNo,
    companionUserId: toOptionalString(item.companionUserId),
    companionServiceId: toOptionalString(item.companionServiceId),
    unitPrice: toOptionalNumber(item.unitPrice),
    nickname: item.nickname || "陪玩",
    headImage: item.headImage,
    sex,
    grabStatus: item.grabStatus as QuickMatchGrabItem["grabStatus"],
    remark: item.remark,
    clubId: toOptionalString(item.clubId),
  };
}

export async function fetchQuickMatchGames(
  token: string,
  signal?: AbortSignal,
  clubId?: string | number | null,
): Promise<MatchGame[]> {
  const query =
    clubId != null && clubId !== ""
      ? `?clubId=${encodeURIComponent(String(clubId))}`
      : "";
  const response = await apiClient<ApiEnvelope<ApiGame[]>>(
    `/client/v1/companion/getQuickMatchGameList${query}`,
    { method: "GET", token, signal },
  );
  const list = requireSuccess(response, "游戏列表加载失败");
  return (list ?? []).map((item) => ({
    id: String(item.id),
    name: item.gameName || "未命名游戏",
    iconUrl: item.iconUrl,
  }));
}

/** 查询俱乐部公开详情（接待代发弹窗展示当前房所属俱乐部） */
export async function fetchQuickMatchClubDetail(
  clubId: string | number,
  token: string,
  signal?: AbortSignal,
): Promise<MatchClub | null> {
  const response = await apiClient<ApiEnvelope<ApiClub | null>>(
    `/client/v1/club/public/detail?id=${encodeURIComponent(String(clubId))}`,
    { method: "GET", token, signal },
  );
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "俱乐部详情加载失败");
  }
  const item = response.data;
  if (!item?.id) return null;
  return {
    id: String(item.id),
    name: item.clubName || "未命名俱乐部",
    logoUrl: item.logoUrl,
    memberCount: item.memberCount,
  };
}

export async function fetchQuickMatchClubs(
  gameId: string,
  token: string,
  signal?: AbortSignal,
): Promise<MatchClub[]> {
  const response = await apiClient<ApiEnvelope<ApiClub[]>>(
    `/client/v1/companion/getQuickMatchClubList?gameId=${encodeURIComponent(gameId)}`,
    { method: "GET", token, signal },
  );
  const list = requireSuccess(response, "俱乐部列表加载失败");
  return (list ?? []).map((item) => ({
    id: String(item.id),
    name: item.clubName || "未命名俱乐部",
    logoUrl: item.logoUrl,
    memberCount: item.memberCount,
  }));
}

export async function fetchClubGameModes(
  clubId: string,
  gameId: string,
  token: string,
  signal?: AbortSignal,
): Promise<MatchMode[]> {
  const response = await apiClient<ApiEnvelope<ApiMode[]>>(
    `/client/v1/companion/getClubGameModeList?clubId=${encodeURIComponent(clubId)}&gameId=${encodeURIComponent(gameId)}`,
    { method: "GET", token, signal },
  );
  const list = requireSuccess(response, "模式列表加载失败");
  return (list ?? []).map((item) => ({
    id: String(item.id),
    name: item.modeName || "未命名模式",
  }));
}

export async function fetchClubGameLevels(
  gameModeId: string,
  token: string,
  signal?: AbortSignal,
): Promise<MatchLevel[]> {
  const response = await apiClient<ApiEnvelope<ApiLevel[]>>(
    `/client/v1/companion/getClubGameLevelList?gameModeId=${encodeURIComponent(gameModeId)}`,
    { method: "GET", token, signal },
  );
  const list = requireSuccess(response, "等级列表加载失败");
  return (list ?? []).map((item) => ({
    id: String(item.id),
    name: item.levelName || "未命名等级",
  }));
}

export async function fetchClubGameServices(
  gameLevelId: string,
  token: string,
  signal?: AbortSignal,
): Promise<MatchService[]> {
  const response = await apiClient<ApiEnvelope<ApiService[]>>(
    `/client/v1/companion/getClubGameServiceList?gameLevelId=${encodeURIComponent(gameLevelId)}`,
    { method: "GET", token, signal },
  );
  const list = requireSuccess(response, "服务列表加载失败");
  return (list ?? []).map((item) => ({
    id: String(item.id),
    name: item.serviceName || "未命名服务",
    malePrice: toNumber(item.malePrice),
    femalePrice: toNumber(item.femalePrice),
    billingUnitName: item.billingUnitName,
    supportMultiCompanion: Boolean(item.supportMultiCompanion),
    companionPreferenceDisplay: item.companionPreferenceDisplay === 1 || item.companionPreferenceDisplay === 2
      ? item.companionPreferenceDisplay
      : 0,
  }));
}

export async function publishQuickMatch(
  payload: PublishQuickMatchPayload,
  token: string,
): Promise<QuickMatchPublishResult> {
  const response = await apiClient<ApiEnvelope<QuickMatchPublishResult>>(
    "/client/v1/quickMatch/publish",
    {
      method: "POST",
      token,
      body: { action: payload },
      // 未实名由进房业务流弹「去实名」，不走全局自动跳转
      suppressRealNameRedirect: true,
    },
  );
  const data = requireSuccess(response, "发布失败，请重试");
  return {
    requestNo: String(data.requestNo),
    inviteId: data.inviteId,
    roomId: data.roomId,
    roomVersion: data.roomVersion,
    expireTime: data.expireTime,
  };
}

export async function fetchQuickMatchDetail(
  requestNo: string,
  token: string,
  signal?: AbortSignal,
): Promise<QuickMatchRequestDetail> {
  const response = await apiClient<ApiEnvelope<ApiRequestDetail>>(
    `/client/v1/quickMatch/detail?requestNo=${encodeURIComponent(requestNo)}`,
    { method: "GET", token, signal },
  );
  const data = requireSuccess(response, "需求详情加载失败");
  const mapped = mapRequestDetail(data);
  if (!mapped) throw new Error("需求详情加载失败");
  return mapped;
}

export async function fetchActiveQuickMatch(
  token: string,
  signal?: AbortSignal,
): Promise<QuickMatchRequestDetail | null> {
  const response = await apiClient<ApiEnvelope<ApiRequestDetail | null>>(
    "/client/v1/quickMatch/active/detail",
    { method: "GET", token, signal },
  );
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "进行中需求查询失败");
  }
  return mapRequestDetail(response.data ?? null);
}

/** 查询当前客服代发的进行中需求（不含本人作为老板发布的需求）；传 buyerUserId 时只查给该老板的代发单 */
export async function fetchDispatchActiveQuickMatch(
  token: string,
  signal?: AbortSignal,
  buyerUserId?: string | number | null,
): Promise<QuickMatchRequestDetail | null> {
  const query =
    buyerUserId != null && buyerUserId !== ""
      ? `?buyerUserId=${encodeURIComponent(String(buyerUserId))}`
      : "";
  const response = await apiClient<ApiEnvelope<ApiRequestDetail | null>>(
    `/client/v1/quickMatch/dispatch/active/detail${query}`,
    { method: "GET", token, signal },
  );
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "代发需求查询失败");
  }
  return mapRequestDetail(response.data ?? null);
}

export async function fetchQuickMatchGrabList(
  requestNo: string,
  token: string,
  signal?: AbortSignal,
): Promise<QuickMatchGrabItem[]> {
  const response = await apiClient<ApiEnvelope<ApiGrab[]>>(
    `/client/v1/quickMatch/grab/list?requestNo=${encodeURIComponent(requestNo)}`,
    { method: "GET", token, signal },
  );
  const list = requireSuccess(response, "抢单列表加载失败");
  return (list ?? []).map(mapGrabItem);
}

export async function raiseQuickMatchPrice(
  requestNo: string,
  surchargeAmount: number,
  requestIdempotencyKey: string,
  token: string,
): Promise<QuickMatchRequestDetail> {
  const response = await apiClient<ApiEnvelope<ApiRequestDetail>>("/client/v1/quickMatch/raisePrice", {
    method: "POST",
    token,
    body: { action: { requestNo, surchargeAmount, requestIdempotencyKey } },
  });
  const detail = mapRequestDetail(requireSuccess(response, "加价失败，请重试"));
  if (!detail) {
    throw new Error("加价结果无效，请刷新后重试");
  }
  return detail;
}

export async function cancelQuickMatch(requestNo: string, token: string): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>("/client/v1/quickMatch/cancel", {
    method: "POST",
    token,
    body: { action: { requestNo } },
  });
  requireVoidSuccess(response, "取消派单失败，请稍后重试");
}

export async function selectAndCreateOrder(
  requestNo: string,
  grabIds: string[],
  token: string,
  surchargeAmount = 0,
  userCardId?: number | string,
): Promise<QuickMatchCreatedOrders> {
  // 活动归属由后端按 requestNo 反查，请求不携带活动 ID。
  const response = await apiClient<ApiEnvelope<ApiCreatedOrders>>(
    "/client/v1/quickMatch/selectAndCreateOrder",
    {
      method: "POST",
      token,
      body: {
        action: {
          requestNo,
          grabIds,
          surchargeAmount,
          ...(userCardId != null ? { userCardId } : {}),
        },
      },
    },
  );
  const data = requireSuccess(response, "创建订单失败");
  const orders: QuickMatchCreatedOrder[] = [];
  for (const item of data.orders ?? []) {
    const orderId = toOptionalString(item.orderId);
    if (!orderId) continue;
    const serviceUserId = toOptionalString(item.serviceUserId);
    orders.push(serviceUserId ? { orderId, serviceUserId } : { orderId });
  }
  return {
    totalPrice: toNumber(data.totalPrice),
    discountAmount: toOptionalNumber(data.discountAmount),
    realPayAmount: toOptionalNumber(data.realPayAmount),
    orders,
  };
}

export async function fetchQuickMatchPayable(
  requestNo: string,
  token: string,
): Promise<QuickMatchPayable> {
  const response = await apiClient<ApiEnvelope<ApiPayable>>(
    `/client/v1/quickMatch/batchPay/payable?requestNo=${encodeURIComponent(requestNo)}`,
    { method: "GET", token },
  );
  const data = requireSuccess(response, "待支付金额查询失败");
  return {
    requestNo: data.requestNo,
    orders: (data.orders ?? []).map((order) => ({ ...order, orderId: String(order.orderId) })),
    orderCount: Number(data.orderCount) || 0,
    totalPrice: toNumber(data.totalPrice),
    discountAmount: toOptionalNumber(data.discountAmount),
    realPayAmount: toOptionalNumber(data.realPayAmount),
  };
}

export async function fetchQuickMatchPaymentPreview(
  requestNo: string,
  grabIds: string[],
  token: string,
  payment?: { paymentMethodCode: "DIAMOND" | "PANXIANG_CARD"; userCardId?: number | string },
): Promise<QuickMatchPaymentPreview> {
  const response = await apiClient<ApiEnvelope<ApiPaymentPreview>>("/client/v1/pay/preview", {
    method: "POST",
    token,
    body: { action: { requestNo, grabIds, ...payment } },
  });
  const data = requireSuccess(response, "支付明细预览获取失败");
  const paymentMethods = (data.paymentMethods ?? []).map((item) => ({
    code: item.code ?? "DIAMOND",
    name: item.name ?? "钻石",
    balance: toNumber(item.balance),
    discountAmount: toNumber(item.discountAmount),
    payableAmount: toNumber(item.payableAmount),
    ...(item.selected !== undefined ? { selected: item.selected } : {}),
    ...(item.userCardId != null ? { userCardId: item.userCardId } : {}),
    ...(item.cardName ? { cardName: item.cardName } : {}),
    ...(item.bgUrl ? { bgUrl: item.bgUrl } : {}),
    ...(item.textColor ? { textColor: item.textColor } : {}),
    ...(item.discountText ? { discountText: item.discountText } : {}),
  }));
  return { totalPrice: toNumber(data.totalPrice), paymentMethods };
}

export async function batchPayQuickMatch(requestNo: string, token: string): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>("/client/v1/quickMatch/batchPay", {
    method: "POST",
    token,
    body: { action: { requestNo } },
  });
  if (response.code === "STAR_NOT_ENOUGH") {
    throw new StarNotEnoughError(response.info);
  }
  requireVoidSuccess(response, "支付失败");
}

export async function ensureAuditionRoom(
  requestNo: string,
  token: string,
): Promise<QuickMatchAuditionRoom> {
  const response = await apiClient<ApiEnvelope<Record<string, unknown>>>(
    "/client/v1/quickMatch/auditionRoom/ensure",
    {
      method: "POST",
      token,
      body: { action: { requestNo } },
      // 未实名由进房业务流弹「去实名」，不走全局自动跳转
      suppressRealNameRedirect: true,
    },
  );
  const data = requireSuccess(response, "试音房创建失败");
  const id =
    data.id != null
      ? String(data.id)
      : data.roomId != null
        ? String(data.roomId)
        : data.voiceRoomId != null
          ? String(data.voiceRoomId)
          : "";
  if (!id) throw new Error("试音房信息不存在");
  return {
    id,
    roomVersion: (data.roomVersion as string | number | undefined) ?? undefined,
    roomName: typeof data.roomName === "string" ? data.roomName : undefined,
    creatorUserId: (data.creatorUserId as string | number | undefined) ?? undefined,
  };
}
