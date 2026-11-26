import { apiClient } from "@/core/network/api-client";
import { getOrderReviewSnapshot } from "./order-review-cache";
import { readOrderTimeFields } from "./order-time-fields";
import { isCurrentReceiver } from "./order-permissions";
import { buyerTransferHint, companionTransferActions, type OrderTransferInfo } from "./order-transfer";
import type {
  OrderFilter,
  OrderItemModel,
  OrderQueryStatus,
  OrderScope,
} from "./order.types";

type ApiEnvelope<T> = { code?: string; info?: string; data?: T };
type ApiPage<T> =
  | {
      records?: T[];
      list?: T[];
      page?: number;
      pages?: number;
      totalPages?: number;
      total?: number;
    }
  | T[];
type ApiOrder = Record<string, unknown>;

const sellerAvatar = require("../../../assets/svgs/order-seller-avatar.svg");

const statusByFilter: Partial<Record<OrderFilter, OrderQueryStatus>> = {
  inProgress: "PROCESSING",
  completed: "FINISHED",
  cancelled: "CANCELED",
};

function stringValue(item: ApiOrder, ...keys: string[]) {
  const value = keys
    .map((key) => item[key])
    .find(
      (candidate) =>
        candidate !== undefined && candidate !== null && candidate !== "",
    );
  return value === undefined ? undefined : String(value);
}

function numberValue(item: ApiOrder, ...keys: string[]) {
  const value = keys
    .map((key) => item[key])
    .find((candidate) => candidate !== undefined && candidate !== null);
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function orderActionId(id: string | number) {
  const numericId = Number(id);
  return Number.isSafeInteger(numericId) ? numericId : id;
}

function recordsFrom(data: ApiPage<ApiOrder> | undefined) {
  if (Array.isArray(data)) return data;
  return data?.records ?? data?.list ?? [];
}

/** 后端订单状态 → 前端展示状态；未收录的原始值按待支付兜底 */
const ORDER_STATUS_BY_RAW: Record<string, OrderItemModel["status"]> = {
  PENDING_PAY: "pendingPayment",
  PAID: "paid",
  ACCEPTED: "waitingService",
  IN_SERVICE: "inService",
  COMPLETED: "completed",
  SETTLED: "completed",
  FINISHED: "completed",
  PARTIAL_REFUNDED: "partiallyRefunded",
  REFUNDED: "refunded",
  CANCELED: "cancelled",
  CANCELLED: "cancelled",
  PROCESSING: "paid",
};

export function mapOrder(
  item: ApiOrder,
  index = 0,
  scope: OrderScope = "place",
  currentUserId?: string,
): OrderItemModel {
  const gameIcon = stringValue(item, "gameIconUrl");
  const receiverAvatar = stringValue(
    item,
    "receiverHeadImage",
    "companionHeadImage",
  );
  const rawStatus = stringValue(
    item,
    "orderStatus",
    "status",
    "orderQryStatus",
  )?.toUpperCase();
  const status: OrderItemModel["status"] =
    ORDER_STATUS_BY_RAW[rawStatus ?? ""] ?? "pendingPayment";
  const id = stringValue(item, "id", "orderId", "orderNo") ?? `order-${index}`;
  const orderType = stringValue(item, "orderType");
  // ACTIVITY：玩家合计=realPayAmount，陪玩合计=price；其它订单保持原口径。
  // 非 ACTIVITY 但带活动字段时，陪玩侧仍取订单总价（兼容旧数据）。
  const isActivityType = orderType === "ACTIVITY";
  const isActivityOrder = numberValue(item, "discountAmount") !== undefined
    || numberValue(item, "refundBaseAmount") !== undefined
    || numberValue(item, "productId") !== undefined;
  // 普通订单合计优先取订单总价；待支付订单的实付金额为零，不能用它覆盖应付总价。
  const total = isActivityType
    ? (scope === "accept"
      ? stringValue(item, "price", "unitPrice", "totalPrice") ?? "0"
      : stringValue(item, "realPayAmount", "totalPrice", "payAmount", "amount") ?? "0")
    : scope === "accept" && isActivityOrder
      ? stringValue(item, "totalPrice", "realPayAmount", "payAmount", "amount") ?? "0"
      : stringValue(item, "totalPrice", "realPayAmount", "payAmount", "amount") ?? "0";
  // 接口分别返回模式、等级和服务，不能只取服务名或用旧标题覆盖。
  const serviceParts = ["gameModeName", "gameLevelName", "serviceName"]
    .map((key) => stringValue(item, key)?.trim())
    .filter(Boolean);
  // 免单与普通退款区分展示，部分退款不能回落成待支付。
  const isFreeOrder = item.isFreeOrder === true;
  const statusLabel =
    isFreeOrder && status === "refunded"
      ? "已免单"
      : isFreeOrder && status === "partiallyRefunded"
        ? "部分免单"
        : scope === "accept" && status === "paid"
          ? "用户已支付"
          : {
              pendingPayment: "待支付",
              paid: "已支付",
              waitingService: "待服务",
              inService: "服务中",
              completed: "已完成",
              partiallyRefunded: "部分退款",
              cancelled: "已取消",
              refunded: "已退款",
            }[status];
  const orderNo = stringValue(item, "orderNo", "orderNumber") ?? id;
  const reviewId = numberValue(item, "reviewId", "orderReviewId");
  // 已评价判定对齐 PC 端 isOrderReviewed：列表字段 + 本机评价快照兜底
  //（提交后列表接口未必立刻回填 reviewExists/reviewId，无兜底会再次显示「评价」）
  const reviewDeleted = item.reviewDeleted === true;
  const reviewExists =
    item.reviewExists === true ||
    reviewId !== undefined ||
    (!reviewDeleted && getOrderReviewSnapshot(orderNo) != null);
  // 后台已删除评价时不给评价入口（对齐 PC placeActions 的 reviewActions）
  const reviewAction: OrderItemModel["actions"] = reviewDeleted
    ? []
    : [
        {
          key: "review",
          label: reviewExists ? "已评价" : "评价",
          variant: "secondary",
        },
      ];
  const placeActions: OrderItemModel["actions"] =
    status === "pendingPayment"
      ? [
          { key: "cancel", label: "取消订单", variant: "secondary" },
          { key: "pay", label: "去支付", variant: "primary" },
        ]
      : status === "paid" || status === "waitingService"
        ? [{ key: "cancel", label: "取消订单", variant: "secondary" }]
        : status === "inService"
          ? [{ key: "complete", label: "完成订单", variant: "primary" }]
          : status === "completed" || status === "partiallyRefunded"
            ? [
                { key: "afterSales", label: "售后", variant: "secondary" },
                ...reviewAction,
                ...(isActivityType
                  ? []
                  : [
                      {
                        key: "reorder" as const,
                        label: "再来一单",
                        variant: "secondary" as const,
                      },
                    ]),
              ]
            : [];
  const times = readOrderTimeFields(item);
  // 一单多陪：列表 companions 已是「参与陪玩」语义；详情 multiCompanionList 含主单（首位），需按接单人 ID 排除
  const mainUserId = numberValue(item, "receiverUserId");
  const companionsRaw: ApiOrder[] =
    Array.isArray(item.companions) && (item.companions as ApiOrder[]).length > 0
      ? (item.companions as ApiOrder[])
      : Array.isArray(item.multiCompanionList)
        ? (item.multiCompanionList as ApiOrder[]).filter(
            (candidate) =>
              mainUserId == null || Number(candidate.userId) !== mainUserId,
          )
        : [];
  const companions: OrderItemModel["companions"] = companionsRaw.map(
    (candidate) => ({
      userId: String(candidate.userId ?? ""),
      nickname: stringValue(candidate, "nickname"),
      headImage: stringValue(candidate, "headImage"),
      clubId: numberValue(candidate, "clubId", "companionClubId"),
      clubName: stringValue(candidate, "clubName", "companionClubName"),
    }),
  );
  const serviceEnd = times.serviceEndTime
    ? Date.parse(times.serviceEndTime)
    : NaN;
  const serviceStart = times.serviceStartTime
    ? Date.parse(times.serviceStartTime)
    : NaN;
  const serviceEnded = Number.isFinite(serviceEnd)
    ? Date.now() >= serviceEnd
    : Number.isFinite(serviceStart) &&
      Date.now() >=
        serviceStart +
          Math.max(1, numberValue(item, "quantity", "count", "num") ?? 1) *
            3_600_000;
  const settled = item.isSettle === true;
  const receiverUserId = stringValue(item, "receiverUserId");
  const buyerUserId = stringValue(item, "buyerUserId");
  const orderTransferInfo = scope === "accept" && item.orderTransferInfo && typeof item.orderTransferInfo === "object"
    ? item.orderTransferInfo as OrderTransferInfo
    : undefined;
  // 对齐 Web acceptActions：已结账不再免单；未结账的已完成订单仍可免单。
  const acceptActions: OrderItemModel["actions"] = settled
    ? status === "inService" && serviceEnded
      ? [{ key: "complete", label: "完成服务", variant: "primary" }]
      : []
    : status === "paid"
      ? [
          { key: "reject", label: "拒绝", variant: "secondary" },
          { key: "accept", label: "同意接单", variant: "primary" },
        ]
      : status === "waitingService"
        ? [{ key: "start", label: "开始订单", variant: "primary" }]
        : status === "inService"
          ? serviceEnded
            ? [
                { key: "free", label: "免单", variant: "secondary" },
                { key: "complete", label: "完成服务", variant: "primary" },
              ]
            : [{ key: "free", label: "免单", variant: "secondary" }]
          : status === "completed"
            ? [{ key: "free", label: "免单", variant: "secondary" }]
            : [];
  return {
    id,
    scope,
    orderNo,
    // 快速匹配单的派单号：支付抽屉取消分流（有 requestNo 只结束本次支付）依赖它
    requestNo: stringValue(item, "quickMatchRequestNo") ?? undefined,
    status,
    statusLabel: orderTransferInfo?.viewerTransferredOut ? "已转出" : statusLabel,
    buyerTransferHint: scope === "place" ? buyerTransferHint(stringValue(item, "statusDesc")) : undefined,
    orderTransferInfo,
    buyerUserId,
    receiverUserId,
    receiverName: stringValue(item, "receiverNickname", "companionName"),
    receiverAvatar: receiverAvatar ? { uri: receiverAvatar } : undefined,
    clubId: numberValue(item, "companionClubId", "clubId", "receiverClubId"),
    // 只认陪玩师本人所属俱乐部；订单归属 clubName（如自营渠道单）不是打手所在俱乐部，不能兜底。
    clubName: stringValue(item, "companionClubName"),
    reviewId,
    reviewExists,
    reviewDeleted,
    sellerName:
      scope === "accept"
        ? (stringValue(item, "buyerNickname") ?? "老板")
        : (stringValue(
            item,
            "receiverNickname",
            "sellerName",
            "companionName",
            "clubName",
          ) ?? "盼之电竞俱乐部"),
    sellerAvatar:
      scope === "accept"
        ? (stringValue(item, "buyerHeadImage") ?? sellerAvatar)
        : (stringValue(
            item,
            "receiverHeadImage",
            "sellerAvatar",
            "clubLogo",
            "logoUrl",
            "headImage",
          ) ?? sellerAvatar),
    serviceName:
      serviceParts.join("-") ||
      stringValue(item, "title", "productName") ||
      "陪玩服务",
    gameName: stringValue(item, "gameName") ?? "未知游戏",
    gameModeName: stringValue(item, "gameModeName"),
    gameLevelName: stringValue(item, "gameLevelName"),
    orderServiceName: stringValue(item, "serviceName"),
    gameIcon: gameIcon ? { uri: gameIcon } : undefined,
    unitPrice: stringValue(item, "unitPrice", "price") ?? total,
    quantity: numberValue(item, "quantity", "count", "num") ?? 1,
    billingUnitName: stringValue(item, "billingUnitName") ?? "小时",
    totalPrice: total,
    surchargeAmount: numberValue(item, "surchargeAmount"),
    hasSurcharge: item.hasSurcharge === true,
    orderType,
    realPayAmount: stringValue(item, "realPayAmount"),
    productId: numberValue(item, "productId"),
    activityId: numberValue(item, "activityId"),
    discountAmount: numberValue(item, "discountAmount"),
    payMethodCode: stringValue(item, "payMethodCode"),
    userCardId: stringValue(item, "userCardId"),
    allowRecharge: typeof item.allowRecharge === "boolean" ? item.allowRecharge : undefined,
    cardName: stringValue(item, "cardName"),
    cardDeductAmount: numberValue(item, "cardDeductAmount"),
    refundBaseAmount: numberValue(item, "refundBaseAmount"),
    freeAmount: isFreeOrder ? stringValue(item, "refundAmount") : undefined,
    remark: stringValue(item, "remark", "buyerRemark"),
    ...times,
    payDeadline: stringValue(item, "payDeadline"),
    multiCompanion: item.multiCompanion === true,
    multiCompanionCount: numberValue(item, "multiCompanionCount"),
    companions,
    // 后端订单数据无独立派单时间字段；普通单的派单时间由 UI 侧回落到支付时间
    dispatchTime: stringValue(item, "dispatchTime", "assignedTime"),
    dispatchDeadline: stringValue(
      item,
      "stopGrabTime",
      "grabEndTime",
      "quickMatchEndTime",
      "quickMatchExpireTime",
      "dispatchExpireTime",
      "expireTime",
    ),
    sourceLabel:
      scope === "dispatch"
        ? stringValue(item, "publishType") === "RECEPTION"
          ? "客服派单"
          : "用户派单"
        : undefined,
    actions: scope === "accept"
      ? isCurrentReceiver({ receiverUserId }, currentUserId)
        ? companionTransferActions(acceptActions, { status, orderType, orderTransferInfo, receiverUserId }, currentUserId, settled)
        : []
      : placeActions,
  };
}

export async function cancelOrder(
  orderId: string,
  token: string,
): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>(
    "/client/v1/order/cancel",
    {
      method: "POST",
      token,
      body: { action: { orderId: Number(orderId), reason: "用户取消订单" } },
    },
  );
  if (response.code !== "SUCCESS")
    throw new Error(response.info || "取消订单失败");
}

export async function completeOrder(
  orderId: string | number,
  token: string,
): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>(
    "/client/v1/order/completeService",
    {
      method: "POST",
      token,
      body: { action: { orderId: orderActionId(orderId) } },
    },
  );
  if (response.code !== "SUCCESS")
    throw new Error(response.info || "完成订单失败");
}

async function postOrderAction(
  path: string,
  orderId: string | number,
  token: string,
): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>(path, {
    method: "POST",
    token,
    body: { action: { orderId: orderActionId(orderId) } },
  });
  if (response.code !== "SUCCESS")
    throw new Error(response.info || "订单操作失败");
}

export function acceptOrder(orderId: string | number, token: string) {
  return postOrderAction("/client/v1/order/accept", orderId, token);
}

export function rejectOrder(orderId: string | number, token: string) {
  return postOrderAction("/client/v1/order/reject", orderId, token);
}

export function startOrderService(orderId: string | number, token: string) {
  return postOrderAction("/client/v1/order/startService", orderId, token);
}

export type MultiCompanionCandidate = {
  userId: number;
  nickname?: string;
  headImage?: string;
};

/** 一单多陪：查询可选参与陪玩列表 */
export async function fetchMultiCompanionCandidates(
  orderId: string | number,
  token: string,
): Promise<MultiCompanionCandidate[]> {
  const response = await apiClient<ApiEnvelope<MultiCompanionCandidate[]>>(
    `/client/v1/order/multiCompanion/candidates?orderId=${encodeURIComponent(String(orderId))}`,
    { method: "GET", token },
  );
  if (response.code !== "SUCCESS")
    throw new Error(response.info || "获取可选陪玩失败");
  return Array.isArray(response.data) ? response.data : [];
}

/** 一单多陪：选择参与陪玩 */
export async function selectMultiCompanions(
  orderId: string | number,
  companionUserIds: number[],
  token: string,
): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>(
    "/client/v1/order/multiCompanion/select",
    {
      method: "POST",
      token,
      body: { action: { orderId: orderActionId(orderId), companionUserIds } },
    },
  );
  if (response.code !== "SUCCESS")
    throw new Error(response.info || "选择陪玩失败");
}

export async function freeOrderService(
  orderId: string | number,
  freeAmount: number,
  token: string,
) {
  const response = await apiClient<ApiEnvelope<unknown>>(
    "/client/v1/order/free",
    {
      method: "POST",
      token,
      body: {
        action: {
          orderId: orderActionId(orderId),
          freeAmount,
          actionType: "COMPANION_FREE",
          reason: "陪玩服务免单",
        },
      },
    },
  );
  if (response.code !== "SUCCESS") throw new Error(response.info || "免单失败");
}

export type AfterSaleMember = {
  userId: number;
  nickname?: string;
  headImage?: string;
  onlineStatus?: number | null;
};

export async function fetchAfterSaleMembers(
  clubId: number,
  token: string,
): Promise<AfterSaleMember[]> {
  const response = await apiClient<ApiEnvelope<AfterSaleMember[]>>(
    `/client/v1/afterSale/memberList?clubId=${encodeURIComponent(clubId)}`,
    { method: "GET", token },
  );
  if (response.code !== "SUCCESS")
    throw new Error(response.info || "售后客服加载失败");
  return Array.isArray(response.data) ? response.data : [];
}

export type OrderReview = {
  id?: number;
  rating: number;
  content?: string;
  imageUrls?: string[];
  anonymous?: boolean;
};
export type OrderReviewInput = {
  rating: number;
  content: string;
  anonymous: boolean;
  imageUrls: string[];
};
export async function submitOrderReview(
  orderNo: string,
  input: OrderReviewInput,
  token: string,
): Promise<void> {
  // 空内容/空图不传字段，与 Web 端 evaluate 的 undefined 口径一致
  const response = await apiClient<ApiEnvelope<unknown>>(
    "/client/v1/afterSale/evaluate",
    {
      method: "POST",
      token,
      body: {
        action: {
          orderNo,
          rating: input.rating,
          anonymous: input.anonymous,
          content: input.content || undefined,
          imageUrls: input.imageUrls.length ? input.imageUrls : undefined,
        },
      },
    },
  );
  if (response.code !== "SUCCESS")
    throw new Error(response.info || "评价提交失败");
}
export async function fetchOrderReview(
  reviewId: number,
  token: string,
): Promise<OrderReview> {
  const response = await apiClient<ApiEnvelope<OrderReview>>(
    `/client/v1/afterSale/review/detail?reviewId=${reviewId}`,
    { method: "GET", token },
  );
  if (response.code !== "SUCCESS" || !response.data)
    throw new Error(response.info || "评价加载失败");
  return response.data;
}

export async function fetchOrderDetail(
  orderId: string,
  token: string,
  signal?: AbortSignal,
): Promise<ApiOrder> {
  const response = await apiClient<ApiEnvelope<ApiOrder>>(
    `/client/v1/order/getDetail?orderId=${encodeURIComponent(orderId)}`,
    {
      method: "GET",
      token,
      signal,
      // The detail endpoint expects orderId as a query parameter.
      headers: { "Content-Type": "application/json" },
    },
  );
  if (response.code !== "SUCCESS" || !response.data)
    throw new Error(response.info || "订单详情加载失败");
  const nested = response.data.orderInfo;
  return nested && typeof nested === "object"
    ? { ...response.data, ...(nested as ApiOrder) }
    : response.data;
}

export type OrderClubBrief = { id: number; name: string; logoUrl?: string };

/** 订单接口只回 companionClubId，俱乐部名称需另查俱乐部公开详情。 */
export async function fetchOrderClub(
  clubId: number,
  signal?: AbortSignal,
): Promise<OrderClubBrief | null> {
  const response = await apiClient<
    ApiEnvelope<{ id?: number | string; clubName?: string; logoUrl?: string | null }>
  >(`/client/v1/club/public/detail?id=${encodeURIComponent(clubId)}`, {
    method: "GET",
    signal,
  });
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "俱乐部信息加载失败");
  }
  const data = response.data;
  if (!data?.id) return null;
  return { id: Number(data.id), name: data.clubName || "未命名俱乐部", logoUrl: data.logoUrl || undefined };
}

export async function fetchOrderPage(
  filter: OrderFilter,
  token: string,
  userId: string,
  scope: OrderScope = "place",
  page = 1,
  pageSize = 20,
  signal?: AbortSignal,
) {
  const orderQryStatus = statusByFilter[filter];
  const userKey = scope === "accept" ? "receiverUserId" : "buyerUserId";
  const items: OrderItemModel[] = [];
  let requestPage = page;
  let hasMore = false;
  // RN 的 AbortSignal 没有 throwIfAborted，直接检查取消状态以兼容真机。
  function assertNotAborted() {
    if (signal?.aborted) {
      const error = new Error("订单加载已取消");
      error.name = "AbortError";
      throw error;
    }
  }
  // 副陪关联失效时服务端会过滤记录，短页或空页仍需按总页数继续补齐。
  do {
    assertNotAborted();
    const response = await apiClient<ApiEnvelope<ApiPage<ApiOrder>>>(
      "/client/v1/order/getPageList",
      {
        method: "POST",
        token,
        body: {
          page: requestPage,
          pageSize,
          action: {
            [userKey]: Number(userId),
            ...(scope === "accept" ? { includeSecondaryCompanion: true } : {}),
            ...(orderQryStatus ? { orderQryStatus } : {}),
          },
        },
        signal,
      },
    );
    assertNotAborted();
    if (response.code !== "SUCCESS" || response.data === undefined) {
      throw new Error(response.info || "订单加载失败");
    }
    const data = response.data;
    const records = recordsFrom(data);
    const total = Array.isArray(data) ? undefined : data.total;
    const totalPages = Array.isArray(data)
      ? undefined
      : (data.totalPages ?? data.pages);
    hasMore =
      totalPages !== undefined
        ? requestPage < totalPages
        : total !== undefined
          ? requestPage * pageSize < total
          : records.length >= pageSize;
    items.push(...records.map((item, index) => mapOrder(item, index, scope, userId)));
    if (!hasMore || scope !== "accept" || items.length >= pageSize) {
      break;
    }
    requestPage++;
  } while (hasMore);
  return {
    items,
    hasMore,
    nextPage: hasMore ? requestPage + 1 : undefined,
  };
}
