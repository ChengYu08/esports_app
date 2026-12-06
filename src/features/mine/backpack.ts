import { formatServerDateTime, parseServerDateTime } from "@/shared/time/server-date";

import type {
  BackpackEntry,
  BackpackPropType,
  BackpackValidType,
} from "./api/backpack.api";

/** 状态角标色调：使用中为品牌色，已过期 / 已回收为置灰 */
export type BackpackTagTone = "active" | "disabled";

/** 背包页签分类 */
export interface BackpackCategory {
  propType: BackpackPropType;
  name: string;
}

export const BACKPACK_CATEGORIES: readonly BackpackCategory[] = [
  { propType: "CARD", name: "名片框" },
  { propType: "CHAT_BUBBLE", name: "聊天气泡" },
  { propType: "AVATAR_FRAME", name: "头像框" },
  { propType: "BADGE", name: "徽章" },
  { propType: "ENTRY_EFFECT", name: "进场特效" },
  { propType: "MOUNT", name: "专属坐骑" },
  { propType: "GIFT_BANNER", name: "送礼横幅" },
];

/** 全量装扮类型名 */
const PROP_TYPE_NAME: Record<string, string> = {
  AVATAR_FRAME: "头像框",
  CARD: "名片框",
  CHAT_BUBBLE: "聊天气泡",
  ENTRY_EFFECT: "进场特效",
  MOUNT: "专属坐骑",
  BADGE: "徽章",
  GIFT_BANNER: "送礼横幅",
};

export function getPropTypeName(propType: BackpackPropType): string {
  return PROP_TYPE_NAME[propType] ?? propType;
}

/** 发放渠道名缺失时的兜底文案（同 PC 端「会员限定 / 活动限定」口径） */
const SOURCE_TYPE_NAME: Record<string, string> = {
  BENEFIT: "会员限定",
  GRADE: "会员限定",
  USER: "专属发放",
  BATCH: "活动限定",
  OTHER: "其他",
};

/** 徽章最多同时佩戴 4 枚（服务端 PropGrantConstant.MAX_BADGE_WEAR_COUNT） */
export const MAX_BADGE_WEAR_COUNT = 4;
export const BADGE_WEAR_LIMIT_MESSAGE = `最多佩戴${MAX_BADGE_WEAR_COUNT}枚徽章`;

const HOUR_MS = 60 * 60 * 1000;

/** 背包视图模型：页面只消费该结构，不直接接触接口字段 */
export interface BackpackItem {
  id: string;
  propId?: string;
  propType: BackpackPropType;
  name: string;
  coverUrl: string;
  /** 动效资源地址（SVGA 文件），无动效为 null */
  animationUrl: string | null;
  /** 动效格式：支持 SVGA 和 VAP 动效，无动效时展示静态封面 */
  animationType: BackpackEntry["animationType"];
  fontColor?: string | null;
  /** 获取途径（发放渠道名） */
  source: string;
  validType: BackpackValidType;
  validStartTime: string | null;
  validEndTime: string | null;
  /** 是否佩戴中 */
  wearing: boolean;
  wearSort?: number | null;
}

/** 根据发放通知中的名称定位唯一的可展示分类。 */
export function resolveGrantedPropCategory(items: readonly BackpackItem[], name: string): BackpackPropType | null {
  const types = [...new Set(items.filter((item) => item.name === name).map((item) => item.propType))];
  if (types.length !== 1 || !BACKPACK_CATEGORIES.some((category) => category.propType === types[0])) {
    return null;
  }
  return types[0];
}

export function toBackpackItem(entry: BackpackEntry): BackpackItem {
  const channelName = entry.channelName?.trim() ?? "";
  return {
    id: entry.id,
    propId: entry.propId,
    propType: entry.propType,
    name: entry.propName ?? "",
    coverUrl: entry.coverUrl?.trim() ?? "",
    animationUrl: entry.animationUrl ?? null,
    animationType: entry.animationType ?? null,
    ...(entry.fontColor === undefined ? {} : { fontColor: entry.fontColor }),
    source: channelName || SOURCE_TYPE_NAME[entry.sourceType ?? ""] || "",
    validType: entry.validType,
    validStartTime: entry.validStartTime ?? null,
    validEndTime: entry.validEndTime ?? null,
    wearing: entry.wearStatus === 1,
    ...(entry.wearSort == null ? {} : { wearSort: entry.wearSort }),
  };
}

type ValidityInput = Pick<BackpackItem, "validType" | "validEndTime">;

/**
 * 卡片有效期文案。时间口径同 PC 端 getValidityText（服务端时间为北京时间，
 * 剩余小时数向上取整），文案按移动端卡片精简为「永久 / 剩余 N 天 / 剩余 N 小时」。
 */
export function getBackpackValidityText(item: ValidityInput, now: number = Date.now()): string {
  if (item.validType === "FOREVER") {
    return "永久";
  }
  if (item.validType === "FOLLOW_GRADE") {
    return "随会员等级生效";
  }
  const expiresAt = parseServerDateTime(item.validEndTime);
  if (!Number.isFinite(expiresAt)) {
    return "限时道具";
  }
  const remainingHours = Math.max(0, Math.ceil((expiresAt - now) / HOUR_MS));
  const days = Math.floor(remainingHours / 24);
  const hours = remainingHours % 24;
  if (days > 0) {
    return `剩余 ${days} 天`;
  }
  if (hours > 0) {
    return `剩余 ${hours} 小时`;
  }
  return "已到期";
}

/** 服务端时间 → 北京时间 "YYYY/MM/DD"；非法或空值返回空串 */
export function formatBackpackDate(value?: string | null): string {
  const epoch = parseServerDateTime(value);
  if (!Number.isFinite(epoch)) {
    return "";
  }
  return formatServerDateTime(epoch).slice(0, 10).replace(/-/g, "/");
}

/** 道具明细的有效期展示：「有效期 2026/11/12-2026/11/16」；缺起止时间时退化为卡片有效期文案 */
export function getBackpackValidityPeriod(
  item: Pick<BackpackItem, "validType" | "validStartTime" | "validEndTime">,
): string {
  if (item.validType === "FOREVER") {
    return "永久有效";
  }
  if (item.validType === "FOLLOW_GRADE") {
    return "随会员等级生效";
  }
  const start = formatBackpackDate(item.validStartTime);
  const end = formatBackpackDate(item.validEndTime);
  if (start && end) {
    return `有效期 ${start}-${end}`;
  }
  if (end) {
    return `有效期 至${end}`;
  }
  return getBackpackValidityText(item);
}

export function filterBackpackByType(
  items: readonly BackpackItem[],
  propType: BackpackPropType,
): BackpackItem[] {
  return items.filter((item) => item.propType === propType);
}

/**
 * 佩戴后的本地状态推进（同 PC 端 changeItemWear 成功后的本地更新）：
 * 徽章可多枚并存，其余类型同类型互斥——佩戴时同类型原佩戴项自动变为未佩戴。
 */
export function applyBackpackWear<
  T extends { id: string; propType: BackpackPropType; wearing: boolean },
>(list: readonly T[], id: string, wearing: boolean): T[] {
  const target = list.find((item) => item.id === id);
  if (!target) {
    return [...list];
  }
  const replacesSameType = wearing && target.propType !== "BADGE";
  return list.map((item) => {
    if (item.id === id) {
      return item.wearing === wearing ? item : { ...item, wearing };
    }
    if (replacesSameType && item.wearing && item.propType === target.propType) {
      return { ...item, wearing: false };
    }
    return item;
  });
}

export interface BadgeWearPlan {
  /** 需要卸下的背包记录 ID */
  unwear: string[];
  /** 需要佩戴的背包记录 ID，按目标顺序排列 */
  wear: string[];
}

/**
 * 徽章编辑「完成」的差量：与当前佩戴状态比对，只提交有变化的记录
 * （同 PC 端逐枚调用 wear 的口径，未变化的记录不发请求）。
 * current 为当前已佩戴徽章 ID，target 为编辑后的目标 ID 顺序。
 */
export function buildBadgeWearPlan(
  current: readonly string[],
  target: readonly string[],
): BadgeWearPlan {
  const currentSet = new Set(current);
  const targetSet = new Set(target);
  return {
    unwear: current.filter((id) => !targetSet.has(id)),
    wear: target.filter((id) => !currentSet.has(id)),
  };
}

/** 把 id 移动到 toIndex（长按拖拽排序用）；越界或未找到时原样返回 */
export function moveBackpackId(
  ids: readonly string[],
  id: string,
  toIndex: number,
): string[] {
  const from = ids.indexOf(id);
  if (from < 0 || toIndex < 0 || toIndex >= ids.length || from === toIndex) {
    return [...ids];
  }
  const next = [...ids];
  next.splice(from, 1);
  next.splice(toIndex, 0, id);
  return next;
}

/** 按给定顺序排列道具：顺序表之外的记录保持接口顺序排在末尾 */
export function sortBackpackByOrder(
  items: readonly BackpackItem[],
  order: readonly string[] | null,
): BackpackItem[] {
  if (!order || order.length === 0) {
    return [...items];
  }
  const rankOf = new Map(order.map((id, index) => [id, index]));
  const rank = (id: string) => rankOf.get(id) ?? order.length;
  return [...items].sort((a, b) => rank(a.id) - rank(b.id));
}

/** 道具明细状态：列表接口只返回生效中的道具，已过期 / 已回收待历史记录接口接入 */
export type BackpackRecordStatus = "active" | "expired" | "reclaimed";

export interface BackpackRecord {
  id: string;
  propType: BackpackPropType;
  name: string;
  coverUrl: string;
  /** 获取途径 */
  source: string;
  status: BackpackRecordStatus;
  /** 有效期展示文案 */
  periodText: string;
}

export const BACKPACK_RECORD_STATUS_META: Record<
  BackpackRecordStatus,
  { label: string; tone: BackpackTagTone }
> = {
  active: { label: "使用中", tone: "active" },
  expired: { label: "已过期", tone: "disabled" },
  reclaimed: { label: "已回收", tone: "disabled" },
};

export type BackpackRecordFilter = "all" | BackpackRecordStatus;

/** 道具明细页签，顺序同设计稿 */
export const BACKPACK_RECORD_FILTERS: readonly { key: BackpackRecordFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "active", label: "使用中" },
  { key: "expired", label: "已过期" },
  { key: "reclaimed", label: "已回收" },
];

const RECORD_STATUS_ORDER: Record<BackpackRecordStatus, number> = {
  active: 0,
  expired: 1,
  reclaimed: 2,
};

export function toBackpackRecord(item: BackpackItem): BackpackRecord {
  return {
    id: item.id,
    propType: item.propType,
    name: item.name,
    coverUrl: item.coverUrl,
    source: item.source,
    status: "active",
    periodText: getBackpackValidityPeriod(item),
  };
}

/** 按页签筛选明细；「全部」按 使用中 → 已过期 → 已回收 分组，组内保持接口顺序 */
export function filterBackpackRecords(
  records: readonly BackpackRecord[],
  filter: BackpackRecordFilter,
): BackpackRecord[] {
  const matched = filter === "all" ? records : records.filter((record) => record.status === filter);
  return [...matched].sort(
    (a, b) => RECORD_STATUS_ORDER[a.status] - RECORD_STATUS_ORDER[b.status],
  );
}
