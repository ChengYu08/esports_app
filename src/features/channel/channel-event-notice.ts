import type { RongCommand } from "@/features/message/rongcloud-command";
import { PLATFORM_NOTICE_USER_ID } from "@/features/message/rongcloud-commands";
import { parseServerDateTime } from "@/shared/time/server-date";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";

/** 触发房间消息流提示的频道事件类型（后端 ChannelEventTypeEnum）：公屏提示与仅收件人可见的私有提示 */
const NOTICE_EVENT_TYPES = new Set(["SYSTEM_MESSAGE", "PRIVATE_MESSAGE"]);

export type ChannelEventNoticeOptions = {
  /** 收到的融云命令（私聊命令消息，发送方为平台通知号） */
  command: RongCommand;
  /** 当前房间 ID：命令必须绑定同一房间实例 */
  roomId: string;
  /** 当前房间实例版本：切房/房间重开后，旧实例的命令一律丢弃 */
  roomVersion: string;
  /** 成员昵称解析：提示正文前缀是用户 ID，展示时替换成昵称（查不到保留原 ID） */
  nicknameOf: (userId: string) => string | undefined;
  /** 当前时间（毫秒），测试可注入；缺省取系统时间 */
  now?: number;
};

/**
 * 频道事件命令 → 房间消息流系统提示（对齐 PC 端 chat store 的 CHANNEL_EVENT 分支）：
 * 服务端在麦位变化（上麦/下麦/被房管请下麦）与排队私有提醒时，经融云私聊命令 CHANNEL_EVENT
 * 推送「{userId} 已上麦」一类文案。校验发送方、时效与房间实例后，把正文前缀的用户 ID
 * 替换成成员昵称，转为 kind=system 的本地消息（不进融云历史，仅本机消息流展示）；
 * 任一校验不通过返回 null，由调用方丢弃。
 */
export function buildChannelEventNotice(options: ChannelEventNoticeOptions): VoiceRoomMessage | null {
  const { command, roomId, roomVersion, nicknameOf } = options;
  const at = options.now ?? Date.now();
  // 平台通知号之外的同名命令不可信，直接丢弃
  if (command.name !== "CHANNEL_EVENT" || command.senderId !== PLATFORM_NOTICE_USER_ID) {
    return null;
  }
  const eventId = typeof command.data.eventId === "string" || typeof command.data.eventId === "number"
    ? String(command.data.eventId)
    : "";
  if (!eventId) {
    return null;
  }
  // 服务端 expireTime 是北京时区墙钟时间（fastjson 序列化 LocalDateTime），统一按 +8 换算后判时效
  const expiresAt = parseServerDateTime(typeof command.data.expireTime === "string" ? command.data.expireTime : undefined);
  if (!Number.isFinite(expiresAt) || expiresAt <= at) {
    return null;
  }
  // 迟到/跨实例命令（切房、房间重开后的 roomVersion 变化）不落到当前消息流
  if (String(command.data.roomId ?? "") !== roomId || String(command.data.roomVersion ?? "") !== roomVersion) {
    return null;
  }
  const type = String(command.data.type ?? "");
  if (!NOTICE_EVENT_TYPES.has(type)) {
    return null;
  }
  const rawMessage = typeof command.data.message === "string" ? command.data.message : "";
  if (!rawMessage) {
    return null;
  }
  // 正文形如「123456 已上麦 / 已下麦 / 被房管请下麦」：前缀用户 ID 就地替换成成员昵称；
  // 排队私有提醒（如「你的连麦申请已被拒绝」）无 ID 前缀，正则不命中原样展示（对齐 PC 端正则替换）
  const content = rawMessage.replace(/^(\d+) /, (_match, id: string) => `${nicknameOf(id) ?? id} `);
  return {
    id: `channel-event:${eventId}`,
    nickname: "系统",
    kind: "system",
    text: content,
    sentAt: at,
  };
}
