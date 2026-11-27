/** RTC 准入结果里与连接决策相关的字段（完整类型见 VoiceRoomRtcToken） */
export type RtcAccess = {
  accessStatus?: string;
  accessMessage?: string;
  token?: string;
  rtcToken?: string;
  channelName?: string;
  rtcChannelName?: string;
  appId?: string;
  uid?: string | number;
  agoraUid?: string | number;
  role?: string;
};

export type RtcAccessKind = "ready" | "not-in-chatroom" | "terminal";

/** 明确失去房间资格后不能继续自动重连。 */
export function isTerminalRtcAccessStatus(status?: string) {
  return status === "KICKED_BANNED" || status === "ROOM_CLOSED" || status === "ROOM_VERSION_CHANGED";
}

/**
 * 准入分类（对齐 PC 端 assertAccess）：只有关房、实例变更、封禁是终止状态；
 * 暂时不在融云聊天室可能是 SDK 自动重入尚未完成，交给退避补偿而不是退房。
 */
export function classifyRtcAccess(access: RtcAccess): RtcAccessKind {
  if (access.accessStatus === "NOT_IN_CHATROOM") {
    return "not-in-chatroom";
  }
  if (access.accessStatus && access.accessStatus !== "READY") {
    return "terminal";
  }
  return "ready";
}

/** 终止连接时展示给用户的原因：优先服务端下发的文案，缺失时按状态兜底 */
export function rtcAccessTerminalMessage(access: RtcAccess) {
  if (access.accessMessage) {
    return access.accessMessage;
  }
  if (access.accessStatus === "KICKED_BANNED") {
    return "你已被移出房间，暂不可重新进入";
  }
  if (access.accessStatus === "ROOM_VERSION_CHANGED") {
    return "房间已重新开启，请重新进入";
  }
  if (access.accessStatus === "ROOM_CLOSED") {
    return "房间已关闭";
  }
  return "当前房间已无法连接";
}
