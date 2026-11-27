/** 频道呼叫接待通知（融云私聊命令 CHANNEL_RECEPTION_CALL 的 data，对齐 PC 端 ChannelReceptionNotice） */
export interface ChannelReceptionCallNotice {
  /** 业务房间唯一键（clubId:roomId），同一房间保留最新一轮 */
  key: string;
  callId: string;
  clubId: string;
  /** 目标频道 ID，接待「进入房间」跳转用 */
  channelId: string;
  roomId: string;
  roomVersion: string;
  roomName: string;
  playerName: string;
  playerAvatar: string;
  calledAt: number;
}

/** 校验 1-19 位数字 ID（对齐 PC 端 readId：字符串或安全整数均可） */
function readId(value: unknown): string {
  if (typeof value !== "string" && !(typeof value === "number" && Number.isSafeInteger(value))) {
    return "";
  }
  const id = String(value);
  return /^[1-9]\d{0,18}$/.test(id) ? id : "";
}

function readText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * 校验并解析呼叫通知 payload：任一关键字段非法即整条丢弃（平台命令不可信输入）。
 * roomVersion 允许 0（房间初始实例），其余 ID 不允许 0。
 */
export function parseReceptionCallNotice(data: unknown): ChannelReceptionCallNotice | null {
  if (!data || typeof data !== "object") {
    return null;
  }
  const payload = data as Record<string, unknown>;
  const clubId = readId(payload.clubId);
  const roomId = readId(payload.roomId);
  const rawVersion = payload.roomVersion;
  const roomVersion = rawVersion === 0 || rawVersion === "0" ? "0" : readId(rawVersion);
  const callId = readText(payload.callId);
  const calledAt = payload.calledAt;
  if (!clubId || !roomId || !roomVersion || !callId || callId.length > 36) {
    return null;
  }
  if (typeof calledAt !== "number" || !Number.isSafeInteger(calledAt) || calledAt <= 0) {
    return null;
  }
  return {
    key: `${clubId}:${roomId}`,
    callId,
    clubId,
    channelId: String(payload.channelId ?? ""),
    roomId,
    roomVersion,
    roomName: readText(payload.roomName) || "频道房间",
    playerName: readText(payload.playerName) || "用户",
    playerAvatar: readText(payload.playerAvatar),
    calledAt,
  };
}
