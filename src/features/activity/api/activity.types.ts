/** 秒杀活动详情类型（字段口径对齐 /client/v1/activity/detail 响应）。 */
export type ActivityButtonStatus =
  | "NOT_STARTED"
  | "ACTIVE"
  | "SOLD_OUT"
  | "ENDED"
  | "DISABLED";

export type ActivityProduct = {
  /** 原价（钻石） */
  originalPrice: number;
  /** 活动价（钻石） */
  activityPrice: number;
  /** 计价单位名，如"小时"/"局"/"次" */
  billingUnitName: string;
};

/** 活动类型：秒杀派单 / 活动领券 */
export type ActivityType = "ACTIVITY_BASED_DISPATCHING" | "ACTIVITY_COUPON_CLAIM" | string;

export type ActivityDetail = {
  activityId: string;
  activityCode: string;
  /** 活动类型，缺省按秒杀派单处理 */
  activityType: ActivityType;
  /** 活动角标文案，默认"活动" */
  displayTag: string;
  /** 主按钮文案，默认"立即参与" */
  actionText: string;
  mainTitle: string;
  subTitle: string;
  /** 服务端 jsoup 清洗过的活动规则 HTML */
  rules: string;
  startTime: string;
  endTime: string;
  /** 服务端当前时间（ISO-8601 带 +08:00），用于本地时钟校准 */
  serverTime: string;
  product: ActivityProduct;
  remainingStock: number;
  /**
   * 当前用户可用的活动券 ID；有值时领券活动应优先展示「去使用」。
   * 未登录或无可用券时为 null。
   */
  usableUserCouponId: string | null;
  buttonStatus: ActivityButtonStatus;
  disabledReason?: string;
};

/** 参与活动（发布活动派单）结果。 */
export type ActivityPublishResult = {
  requestNo: string;
  roomId: string | null;
  roomVersion: number | null;
  expireTime: string;
};

/** 活动需求确认页预览（对齐 /client/v1/activity/match/preview）。 */
export type ActivityMatchPreview = {
  activityId: number;
  activityType: string;
  activityCode: string;
  activityName: string;
  userCouponId: number | null;
  couponName: string | null;
  gameId: number | null;
  gameName: string | null;
  gameIconUrl: string | null;
  gameModeId: number | null;
  modeName: string | null;
  gameLevelId: number | null;
  levelName: string | null;
  gameServiceId: number | null;
  clubId: number | null;
  clubName: string | null;
  clubLogoUrl: string | null;
  clubMemberCount: number | null;
  serviceName: string;
  billingUnitCode: string | null;
  billingUnitName: string | null;
  unitDurationMinutes: number | null;
  quantity: number;
  needVoice: boolean;
  originalPrice: number;
  discountAmount: number;
  realPayAmount: number;
};
