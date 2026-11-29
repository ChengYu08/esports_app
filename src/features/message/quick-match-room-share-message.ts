export type QuickMatchRoomShareCardData = {
  eventId: string;
  requestNo: string;
  status?: string;
  publishSource?: string;
  buyerUserId?: string;
  buyerNickname?: string;
  buyerAvatar?: string;
  activityName?: string;
  gameName?: string;
  modeName?: string;
  levelName?: string;
  serviceName?: string;
  maleUnitPrice?: number | string;
  femaleUnitPrice?: number | string;
  quantity?: number | string;
  billingUnitCode?: string;
  billingUnitName?: string;
  unitDurationMinutes?: number | string;
  surchargeAmount?: number | string;
  discountAmount?: number | string;
  realPayAmount?: number | string;
  needVoice?: boolean;
  genderRequirement?: string;
  companionPreference?: number;
  remark?: string;
  content?: string;
  createTime?: string;
  sentAt?: string;
};

/** 实时及历史统一按业务事件去重，普通消息保持原有顺序和数量。 */
export function dedupeQuickMatchRoomShares<T extends { id?: string; quickMatchShare?: QuickMatchRoomShareCardData }>(messages: T[]): T[] {
  const events = new Map<string, number>();
  const result: T[] = [];
  for (const message of messages) {
    const eventId = message.quickMatchShare?.eventId;
    if (!eventId) {
      result.push(message);
      continue;
    }
    const index = events.get(eventId);
    if (index != null) {
      if (result[index]?.id === eventId && message.id !== eventId) {
        result[index] = message;
      }
      continue;
    }
    events.set(eventId, result.length);
    result.push(message);
  }
  return result;
}

/** 解析融云 Web/原生普通自定义消息包装，实时与历史共用。 */
export function parseQuickMatchRoomShare(message: unknown): QuickMatchRoomShareCardData | null {
  const queue: unknown[] = [message];
  let recognized = false;
  let candidate: Record<string, unknown> | null = null;
  for (let index = 0; index < queue.length && index < 20; index++) {
    let value = queue[index];
    if (typeof value === "string") {
      try { value = JSON.parse(value); } catch { continue; }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }
    const fields = value as Record<string, unknown>;
    if ([fields.name, fields.msgType, fields.commandName, fields.identifier, fields.messageIdentifier, fields.objectName].includes("QUICK_MATCH_ROOM_SHARE")) {
      recognized = true;
    }
    if (typeof fields.eventId === "string" && fields.eventId && typeof fields.requestNo === "string" && fields.requestNo) {
      candidate = fields;
    }
    for (const key of ["rawData", "fields", "msgFields", "data", "content"]) {
      if (fields[key] != null) {
        queue.push(fields[key]);
      }
    }
  }
  if (!recognized || !candidate) {
    return null;
  }
  const card: QuickMatchRoomShareCardData = { eventId: String(candidate.eventId), requestNo: String(candidate.requestNo) };
  const textKeys = ["status", "publishSource", "buyerUserId", "buyerNickname", "buyerAvatar", "activityName", "gameName", "modeName",
    "levelName", "serviceName", "billingUnitCode", "billingUnitName",
    "genderRequirement", "remark", "content", "createTime", "sentAt"] as const;
  for (const key of textKeys) {
    if (typeof candidate[key] === "string") {
      card[key] = candidate[key] as string;
    }
  }
  const numericKeys = ["maleUnitPrice", "femaleUnitPrice", "quantity", "unitDurationMinutes", "surchargeAmount", "discountAmount", "realPayAmount"] as const;
  for (const key of numericKeys) {
    const amount = candidate[key];
    if ((typeof amount === "number" || (typeof amount === "string" && !!amount.trim())) && Number.isFinite(Number(amount))) {
      card[key] = amount;
    }
  }
  // 融云原生普通自定义消息的 fields 会把布尔值和数字转换成字符串。
  if (candidate.needVoice === true || candidate.needVoice === "true") {
    card.needVoice = true;
  } else if (candidate.needVoice === false || candidate.needVoice === "false") {
    card.needVoice = false;
  }
  if (candidate.companionPreference === 1 || candidate.companionPreference === "1") {
    card.companionPreference = 1;
  } else if (candidate.companionPreference === 2 || candidate.companionPreference === "2") {
    card.companionPreference = 2;
  }
  return card;
}
