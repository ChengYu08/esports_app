import { parseServerDateTime } from "@/shared/time/server-date";

export type MatchGame = {
  id: string;
  name: string;
  iconUrl?: string;
};

export type MatchClub = {
  id: string;
  name: string;
  logoUrl?: string;
  memberCount?: number;
};

export type MatchMode = {
  id: string;
  name: string;
};

export type MatchLevel = {
  id: string;
  name: string;
};

export type MatchService = {
  id: string;
  name: string;
  malePrice: number;
  femalePrice: number;
  billingUnitName?: string;
  supportMultiCompanion: boolean;
  /** 陪玩人数配置：0隐藏、1默认单陪、2默认双陪 */
  companionPreferenceDisplay: 0 | 1 | 2;
};

/** 0不限 / 1男 / 2女 */
export type MatchGenderRequirement = 0 | 1 | 2;

/** 1单陪 / 2双陪 */
export type MatchCompanionPreference = 1 | 2;

export type MatchVoiceOption = "不试音" | "需试音";

export type PublishQuickMatchPayload = {
  clubId: number;
  publishType: "BUYER" | "RECEPTION";
  /** 接待代发时必填：老板（语聊房房主）用户 ID */
  buyerUserId?: number;
  /** 频道房内发布时用于关联发单通知 */
  roomId?: number;
  gameId: number;
  gameModeId: number;
  gameLevelId: number;
  gameServiceId: number;
  genderRequirement: number;
  quantity: number;
  needVoice: boolean;
  voiceRequirement?: "NONE";
  rankRequirement?: "UNLIMITED" | "STAR" | "KING" | "GLORY" | "PEAK";
  companionPreference?: 1 | 2;
  remark?: string;
};

export type QuickMatchPublishResult = {
  requestNo: string;
  inviteId?: string | number | null;
  roomId?: number | string | null;
  roomVersion?: number | string | null;
  expireTime?: string;
};

export type QuickMatchGrabStatus = "GRABBED" | "SUCCESS" | "FAILED";

export type QuickMatchGrabItem = {
  id: string;
  requestNo?: string;
  companionUserId?: string;
  companionServiceId?: string;
  unitPrice?: number;
  nickname: string;
  headImage?: string;
  /** 0未知 1男 2女 */
  sex: 0 | 1 | 2;
  grabStatus?: QuickMatchGrabStatus;
  remark?: string;
  clubId?: string;
};

/** 活动卡逐行文案（仅活动需求输出） */
export type QuickMatchCardItem = {
  label: string;
  value: { text: string };
};

export type QuickMatchRequestDetail = {
  requestNo: string;
  memberOrder?: boolean;
  clubId?: string;
  gameId?: string;
  gameModeId?: string;
  gameLevelId?: string;
  gameServiceId?: string;
  gameName?: string;
  modeName?: string;
  levelName?: string;
  serviceName?: string;
  billingUnitName?: string;
  genderRequirement?: number;
  quantity?: number;
  maleUnitPrice?: number;
  femaleUnitPrice?: number;
  needVoice?: boolean;
  companionPreference?: 1 | 2 | null;
  roomId?: string | null;
  roomVersion?: string | null;
  remark?: string;
  /** MATCHING / ORDERED / CANCELLED / EXPIRED */
  status?: string;
  expireTime?: string;
  createTime?: string;
  surchargeAmount?: number;
  publishType?: "BUYER" | "RECEPTION" | string;
  buyerUserId?: string;
  buyerNickname?: string;
  dispatcherUserId?: string;
  /** 发布来源：QUICK_MATCH 普通派单 / ACTIVITY 活动派单（旧数据可能缺省） */
  publishSource?: string;
  /** 关联活动 ID（Long 转字符串，仅活动需求输出） */
  activityId?: string;
  /** 活动编码；非空即视为活动模式 */
  activityCode?: string;
  /** 活动类型（如 SECKILL） */
  activityType?: string;
  /** 活动卡逐行文案 */
  cardItems?: QuickMatchCardItem[];
  /** 活动优惠金额快照 */
  discountAmount?: number;
  /** 活动实付金额快照 */
  realPayAmount?: number;
  /** 本次最多可选抢单人数（活动=1；普通需求不输出，维持多选） */
  maxSelectableCount?: number;
};

export type QuickMatchPayable = {
  requestNo?: string;
  orders?: { orderId: string; companionUserId?: string | number; companionNickname?: string; companionAvatar?: string; gameName?: string; gameModeName?: string; gameLevelName?: string; serviceName?: string; quantity?: number; billingUnitName?: string; totalPrice?: number | string; realPayAmount?: number | string }[];
  orderCount: number;
  /** 订单原价合计 */
  totalPrice: number;
  /** 优惠合计（活动/券） */
  discountAmount?: number;
  /** 实付合计；比对与扣款以此为准 */
  realPayAmount?: number;
};

export type QuickMatchPaymentMethodItem = {
  code: string;
  name: string;
  balance: number;
  discountAmount: number;
  payableAmount: number;
  selected?: boolean;
  userCardId?: string | number;
  cardName?: string;
  bgUrl?: string;
  textColor?: string;
  discountText?: string;
};

/** 建单前支付明细预览（/client/v1/pay/preview） */
export type QuickMatchPaymentPreview = {
  totalPrice: number;
  paymentMethods: QuickMatchPaymentMethodItem[];
};

export type QuickMatchCreatedOrder = {
  orderId: string;
  serviceUserId?: string;
};

export type QuickMatchCreatedOrders = {
  totalPrice: number;
  /** 活动优惠金额（仅活动订单返回） */
  discountAmount?: number;
  /** 活动实付金额（仅活动订单返回） */
  realPayAmount?: number;
  orders: QuickMatchCreatedOrder[];
};

export type QuickMatchAuditionRoom = {
  id: string;
  roomVersion?: string | number;
  roomName?: string;
  creatorUserId?: string | number;
};

/** 一陪多单由服务配置决定，不能根据单双陪偏好是否为空判断。 */
export function isMultiCompanionRequest(
  detail: QuickMatchRequestDetail | null | undefined,
  service: MatchService | null | undefined,
): boolean {
  return Boolean(detail && service && detail.gameServiceId === service.id && service.supportMultiCompanion);
}

/** 抢单选人上限（与 PC / 后端 @Size(max = 3) 一致） */
export const QUICK_MATCH_MAX_SELECT = 3;

/** 活动模式判定：只认 activityCode 非空；为空即普通模式，行为保持不变 */
export function isActivityQuickMatch(
  detail: QuickMatchRequestDetail | null | undefined,
): boolean {
  return Boolean(detail && detail.activityCode && detail.activityCode.trim() !== "");
}

/** 选人上限：活动模式用 maxSelectableCount（缺省兜底单选 1），普通模式维持 3 人多选 */
export function resolveMaxSelectableCount(
  detail: QuickMatchRequestDetail | null | undefined,
): number {
  if (!isActivityQuickMatch(detail)) return QUICK_MATCH_MAX_SELECT;
  const count = Number(detail?.maxSelectableCount);
  if (Number.isFinite(count) && count >= 1) return Math.trunc(count);
  return 1;
}

/**
 * 选人切换纯逻辑（便于单测/跨容器复用）：
 * - 点已选中的 → 取消选中；
 * - 未达上限 → 追加；
 * - 达上限且上限为 1（活动单选）→ 点其他人直接切换；
 * - 达上限且上限 > 1 → 保持不变并提示超限。
 */
export function applyGrabSelection(
  prev: string[],
  grabId: string,
  maxSelectable: number,
): { ids: string[]; overLimit: boolean } {
  if (prev.includes(grabId)) {
    return { ids: prev.filter((id) => id !== grabId), overLimit: false };
  }
  if (prev.length >= maxSelectable) {
    if (maxSelectable <= 1) {
      return { ids: [grabId], overLimit: false };
    }
    return { ids: prev, overLimit: true };
  }
  return { ids: [...prev, grabId], overLimit: false };
}

/** 从选中列表中剔除已消失的候选人；支付确认冻结期间保持原选择不变 */
export function pruneSelectedIds(
  selected: string[],
  candidates: QuickMatchGrabItem[],
): string[] {
  return selected.filter((id) => candidates.some((item) => item.id === id));
}

export function isQuickMatchActive(request: QuickMatchRequestDetail | null): boolean {
  if (!request || request.status !== "MATCHING") return false;
  if (!request.expireTime) return true;
  return parseServerDateTime(request.expireTime) > Date.now();
}

/**
 * 语聊房「派单匹配中」判定（任务 4）：当前用户有进行中的活动需求。
 * 条件：需求进行中（MATCHING 且未过期）+ 活动派单（publishSource === "ACTIVITY" 或 activityCode 非空）+ 本人发起。
 * buyerUserId 有值时二次校验；缺省视为本人（/quickMatch/active/detail 仅返回调用者自己的需求）。
 */
export function isOwnActiveActivityRequest(
  active: QuickMatchRequestDetail | null | undefined,
  userId: string | number | null | undefined,
): boolean {
  if (userId == null || String(userId) === "") return false;
  if (!active || !isQuickMatchActive(active)) return false;
  // 活动判定与详情页 isActivityQuickMatch 同源：publishSource 为 ACTIVITY，或 activityCode 非空（旧数据可能缺省 publishSource）
  if (active.publishSource !== "ACTIVITY" && !isActivityQuickMatch(active)) return false;
  const buyerUserId = active.buyerUserId;
  if (buyerUserId == null || buyerUserId === "") return true;
  return buyerUserId === String(userId);
}
