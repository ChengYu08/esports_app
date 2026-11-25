import { apiClient } from "@/core/network/api-client";
import type { MyActivityCoupon, UserCouponStatus } from "@/features/coupon/api/coupon.types";

import type {
  ActivityButtonStatus,
  ActivityDetail,
  ActivityMatchPreview,
  ActivityPublishResult,
} from "./activity.types";

type ApiEnvelope<T> = { success?: boolean; code?: string; info?: string; data?: T };

type ApiActivityDetail = {
  activityId?: number | string;
  activityCode?: string;
  activityType?: string | null;
  displayTag?: string | null;
  actionText?: string | null;
  mainTitle?: string;
  subTitle?: string;
  rules?: string;
  startTime?: string;
  endTime?: string;
  serverTime?: string;
  product?: { originalPrice?: number | string | null; activityPrice?: number | string | null; billingUnitName?: string | null } | null;
  stock?: { remainingStock?: number | null } | null;
  usableUserCouponId?: number | string | null;
  buttonStatus?: string;
  disabledReason?: string | null;
};

type ApiMyActivityCoupon = {
  userCouponId?: number | string;
  couponId?: number | string;
  couponName?: string | null;
  discountType?: string | null;
  discountValue?: number | string | null;
  paymentMethodCode?: string | null;
  sourceType?: string | null;
  activityId?: number | string;
  activityType?: string | null;
  activityName?: string | null;
  clubId?: number | string | null;
  clubName?: string | null;
  acquiredTime?: string | null;
  validStartTime?: string | null;
  validEndTime?: string | null;
  status?: string | null;
  usable?: boolean | null;
};

const USER_COUPON_STATUSES: readonly UserCouponStatus[] = [
  "UNUSED",
  "USED",
  "EXPIRED",
  "INVALID",
];

type ApiActivityPublishResult = {
  requestNo?: string;
  roomId?: number | string | null;
  roomVersion?: number | null;
  expireTime?: string;
};

type ApiActivityMatchPreview = {
  activityId?: number | string;
  activityType?: string | null;
  activityCode?: string | null;
  activityName?: string | null;
  userCouponId?: number | string | null;
  couponName?: string | null;
  gameId?: number | string | null;
  gameName?: string | null;
  gameIconUrl?: string | null;
  gameModeId?: number | string | null;
  modeName?: string | null;
  gameLevelId?: number | string | null;
  levelName?: string | null;
  gameServiceId?: number | string | null;
  clubId?: number | string | null;
  clubName?: string | null;
  clubLogoUrl?: string | null;
  clubMemberCount?: number | string | null;
  serviceName?: string | null;
  billingUnitCode?: string | null;
  billingUnitName?: string | null;
  unitDurationMinutes?: number | string | null;
  quantity?: number | string | null;
  needVoice?: boolean | null;
  originalPrice?: number | string | null;
  discountAmount?: number | string | null;
  realPayAmount?: number | string | null;
};

const BUTTON_STATUSES: readonly ActivityButtonStatus[] = [
  "NOT_STARTED",
  "ACTIVE",
  "SOLD_OUT",
  "ENDED",
  "DISABLED",
];

/** 本项目成功包络可能省略 data（见 joined/current 先例），缺失时兜底抛错。 */
function requireSuccess<T>(response: ApiEnvelope<T | null | undefined>, fallback: string): T {
  if (response.code !== "SUCCESS" || response.data === undefined || response.data === null) {
    throw new Error(response.info || fallback);
  }
  return response.data;
}

/** 宽松转数字：非法/缺失兜底 0。 */
function toNumber(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return parsed;
}

function readButtonStatus(value: unknown): ActivityButtonStatus {
  const text = typeof value === "string" ? value.trim() : "";
  if ((BUTTON_STATUSES as readonly string[]).includes(text)) {
    return text as ActivityButtonStatus;
  }
  return "ACTIVE";
}

function readUserCouponStatus(value: unknown): UserCouponStatus {
  const text = typeof value === "string" ? value.trim() : "";
  if ((USER_COUPON_STATUSES as readonly string[]).includes(text)) {
    return text as UserCouponStatus;
  }
  return "UNUSED";
}

function readOptionalId(value: unknown): string | null {
  if (value == null || value === "") {
    return null;
  }
  const text = String(value).trim();
  return text || null;
}

function readOptionalNumber(value: unknown): number | null {
  if (value == null || value === "") {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

function mapActivityPublishResult(data: ApiActivityPublishResult, fallback: string): ActivityPublishResult {
  if (!(data.requestNo || "").trim()) {
    throw new Error(fallback);
  }
  return {
    requestNo: String(data.requestNo).trim(),
    roomId: data.roomId == null || data.roomId === "" ? null : String(data.roomId),
    roomVersion: data.roomVersion == null ? null : Number(data.roomVersion),
    expireTime: (data.expireTime || "").trim(),
  };
}

function mapActivityMatchPreview(data: ApiActivityMatchPreview): ActivityMatchPreview {
  return {
    activityId: Math.trunc(toNumber(data.activityId)),
    activityType: (data.activityType || "").trim(),
    activityCode: (data.activityCode || "").trim(),
    activityName: (data.activityName || "").trim(),
    userCouponId: readOptionalNumber(data.userCouponId),
    couponName: data.couponName ?? null,
    gameId: readOptionalNumber(data.gameId),
    gameName: data.gameName ?? null,
    gameIconUrl: data.gameIconUrl ?? null,
    gameModeId: readOptionalNumber(data.gameModeId),
    modeName: data.modeName ?? null,
    gameLevelId: readOptionalNumber(data.gameLevelId),
    levelName: data.levelName ?? null,
    gameServiceId: readOptionalNumber(data.gameServiceId),
    clubId: readOptionalNumber(data.clubId),
    clubName: data.clubName ?? null,
    clubLogoUrl: data.clubLogoUrl ?? null,
    clubMemberCount: readOptionalNumber(data.clubMemberCount),
    serviceName: (data.serviceName || "").trim(),
    billingUnitCode: data.billingUnitCode ?? null,
    billingUnitName: data.billingUnitName ?? null,
    unitDurationMinutes: readOptionalNumber(data.unitDurationMinutes),
    quantity: Math.max(1, Math.trunc(toNumber(data.quantity) || 1)),
    needVoice: data.needVoice !== false,
    originalPrice: toNumber(data.originalPrice),
    discountAmount: toNumber(data.discountAmount),
    realPayAmount: toNumber(data.realPayAmount),
  };
}

function mapMyActivityCoupon(data: ApiMyActivityCoupon): MyActivityCoupon {
  const userCouponId = Number(data.userCouponId);
  if (!Number.isFinite(userCouponId)) {
    throw new Error("抢券结果无效");
  }
  const discountType =
    data.discountType === "PERCENTAGE" ? "PERCENTAGE" : "FIXED_AMOUNT";
  return {
    userCouponId,
    couponId: Math.trunc(toNumber(data.couponId)),
    couponName: (data.couponName || "").trim(),
    discountType,
    discountValue: toNumber(data.discountValue),
    paymentMethodCode: data.paymentMethodCode ?? null,
    sourceType: (data.sourceType || "").trim() || "ACTIVITY",
    activityId: Math.trunc(toNumber(data.activityId)),
    activityType: (data.activityType || "").trim(),
    activityName: data.activityName ?? null,
    clubId:
      data.clubId == null || data.clubId === ""
        ? null
        : Math.trunc(toNumber(data.clubId)),
    clubName: data.clubName ?? null,
    acquiredTime: data.acquiredTime ?? null,
    validStartTime: data.validStartTime ?? null,
    validEndTime: data.validEndTime ?? null,
    status: readUserCouponStatus(data.status),
    usable: Boolean(data.usable),
  };
}

/**
 * 秒杀活动详情。公开可匿名；已登录时由 apiClient 自动附带 token，
 * 以便返回 usableUserCouponId 等用户态字段。
 */
export async function fetchActivityDetail(activityCode: string, signal?: AbortSignal): Promise<ActivityDetail> {
  const response = await apiClient<ApiEnvelope<ApiActivityDetail>>("/client/v1/activity/detail", {
    method: "POST",
    body: { action: { activityCode } },
    signal,
  });
  const data = requireSuccess(response, "活动信息加载失败");
  return {
    activityId: String(data.activityId ?? ""),
    activityCode: (data.activityCode || "").trim(),
    activityType: (data.activityType || "").trim() || "ACTIVITY_BASED_DISPATCHING",
    displayTag: (data.displayTag || "").trim() || "活动",
    actionText: (data.actionText || "").trim() || "立即参与",
    mainTitle: (data.mainTitle || "").trim(),
    subTitle: (data.subTitle || "").trim(),
    rules: data.rules || "",
    startTime: (data.startTime || "").trim(),
    endTime: (data.endTime || "").trim(),
    serverTime: (data.serverTime || "").trim(),
    product: {
      originalPrice: toNumber(data.product?.originalPrice),
      activityPrice: toNumber(data.product?.activityPrice),
      billingUnitName: (data.product?.billingUnitName || "").trim(),
    },
    remainingStock: Math.max(0, Math.trunc(toNumber(data.stock?.remainingStock))),
    usableUserCouponId: readOptionalId(data.usableUserCouponId),
    buttonStatus: readButtonStatus(data.buttonStatus),
    disabledReason: (data.disabledReason || "").trim() || undefined,
  };
}

/** 领取活动优惠券，需登录。响应直接用于成功弹窗卡券展示。 */
export async function claimActivityCoupon(
  activityId: string,
  token: string,
  signal?: AbortSignal,
): Promise<MyActivityCoupon> {
  const response = await apiClient<ApiEnvelope<ApiMyActivityCoupon>>(
    "/client/v1/activity/coupon/claim",
    {
      method: "POST",
      token,
      body: { action: { activityId: Number(activityId) } },
      signal,
    },
  );
  const data = requireSuccess(response, "抢券失败");
  return mapMyActivityCoupon(data);
}

/** 参与活动：发布活动派单，需登录（token 显式传入）。 */
export async function publishActivity(
  activityId: string,
  token: string,
  signal?: AbortSignal,
): Promise<ActivityPublishResult> {
  const response = await apiClient<ApiEnvelope<ApiActivityPublishResult>>("/client/v1/activity/publish", {
    method: "POST",
    token,
    body: { action: { activityId: Number(activityId) } },
    signal,
    // 未实名/三要素/人脸由活动参与流按缺口分流引导，不走全局自动跳转
    suppressRealNameRedirect: true,
  });
  const data = requireSuccess(response, "参与活动失败");
  return mapActivityPublishResult(data, "参与活动失败");
}

/** 活动需求确认页预览；用券场景优先只传 userCouponId。 */
export async function previewActivityMatch(
  payload: { userCouponId?: number; activityId?: number },
  token: string,
  signal?: AbortSignal,
): Promise<ActivityMatchPreview> {
  if (payload.userCouponId == null && payload.activityId == null) {
    throw new Error("活动ID和用户优惠券ID不能同时为空");
  }
  const response = await apiClient<ApiEnvelope<ApiActivityMatchPreview>>(
    "/client/v1/activity/match/preview",
    {
      method: "POST",
      token,
      body: { action: payload },
      signal,
    },
  );
  const data = requireSuccess(response, "活动需求加载失败");
  return mapActivityMatchPreview(data);
}

/** 使用活动优惠券创建匹配需求。 */
export async function useActivityCoupon(
  userCouponId: number,
  needVoice: boolean,
  token: string,
  signal?: AbortSignal,
): Promise<ActivityPublishResult> {
  const response = await apiClient<ApiEnvelope<ApiActivityPublishResult>>(
    "/client/v1/activity/coupon/use",
    {
      method: "POST",
      token,
      body: { action: { userCouponId, needVoice } },
      signal,
      suppressRealNameRedirect: true,
    },
  );
  const data = requireSuccess(response, "用券失败，请稍后重试");
  return mapActivityPublishResult(data, "用券失败，请稍后重试");
}
