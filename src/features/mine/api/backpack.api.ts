import { apiClient } from "@/core/network/api-client";

type ApiEnvelope<T> = { code?: string; info?: string; data?: T };

/** 装扮类型，取值与服务端 PropTypeEnum 的序列化值一致 */
export type BackpackPropType =
  | "AVATAR_FRAME"
  | "CARD"
  | "CHAT_BUBBLE"
  | "ENTRY_EFFECT"
  | "MOUNT"
  | "BADGE"
  | "GIFT_BANNER";

/** 有效期类型（PropValidTypeEnum）：三种固定期限 + 永久 + 跟随会员等级 */
export type BackpackValidType =
  | "SEVEN_DAY"
  | "THIRTY_DAY"
  | "FIXED_DAYS"
  | "FOREVER"
  | "FOLLOW_GRADE";

/** 发放来源（PropSourceTypeEnum） */
export type BackpackSourceType = "BENEFIT" | "USER" | "GRADE" | "BATCH" | "OTHER";

/**
 * GET /client/v1/propBackpack/list 的单条记录。
 * 服务端已按「道具 + 来源」合并，且只返回当前生效中的道具；
 * 过期、已回收的记录不会出现在该接口（暂无历史记录接口）。
 */
export interface BackpackEntry {
  /** 背包记录 ID，服务端按字符串序列化避免 Long 精度丢失 */
  id: string;
  propId: string;
  propName: string;
  propType: BackpackPropType;
  sourceType?: BackpackSourceType | null;
  channelCode?: string | null;
  /** 发放渠道名称，取不到时服务端回退为渠道编码 */
  channelName?: string | null;
  coverUrl?: string | null;
  animationUrl?: string | null;
  animationType?: "SVGA" | "VAP" | null;
  fontColor?: string | null;
  validType: BackpackValidType;
  /** 北京时间 "yyyy-MM-dd HH:mm:ss"，不带时区后缀 */
  validStartTime?: string | null;
  validEndTime?: string | null;
  /** 0 未佩戴 1 佩戴中 */
  wearStatus: 0 | 1;
  wearSort?: number | null;
}

/** 按背包记录顺序保存当前已佩戴徽章。 */
export async function saveBadgeWearOrder(backpackIds: string[], token?: string): Promise<void> {
  const response = await apiClient<ApiEnvelope<unknown>>("/client/v1/propBackpack/badge/order", {
    method: "POST", token, body: { backpackIds },
  });
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "保存徽章顺序失败");
  }
}

export async function fetchBackpackList(
  propType?: BackpackPropType,
  token?: string,
  signal?: AbortSignal,
): Promise<BackpackEntry[]> {
  const query = propType ? `?propType=${encodeURIComponent(propType)}` : "";
  const response = await apiClient<ApiEnvelope<BackpackEntry[]>>(
    `/client/v1/propBackpack/list${query}`,
    { token, signal },
  );
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "背包加载失败");
  }
  // 同 PC 端 useBackpack.loadInventory：列表结构不完整视为加载失败
  if (!Array.isArray(response.data)) {
    throw new Error("背包列表数据不完整");
  }
  return response.data;
}

/**
 * 佩戴或卸下道具：wearType 1 佩戴、2 卸下。
 * 参数走 query（服务端 @RequestParam），调用方式同 PC 端 changeItemWear。
 * 服务端规则：徽章最多 4 枚并存，其余类型同类型互斥、佩戴自动替换。
 */
export async function changeBackpackWear(
  backpackId: string,
  wearType: 1 | 2,
  token?: string,
  signal?: AbortSignal,
): Promise<void> {
  const query = `backpackId=${encodeURIComponent(backpackId)}&wearType=${wearType}`;
  const response = await apiClient<ApiEnvelope<unknown>>(
    `/client/v1/propBackpack/wear?${query}`,
    { method: "POST", token, signal, body: {} },
  );
  // R<Void> 成功时 data 为空，只判定业务码
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "操作失败，请重试");
  }
}
