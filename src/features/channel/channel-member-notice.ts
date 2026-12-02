import {
  buildMemberChangeMessage,
  memberChangeNoticeKey,
  shouldSkipMemberChangeNotice,
  type MemberChangeAction,
} from "@/features/voice-room/member-change-notice";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";

/** 融云聊天室成员动作（RCIMIWChatRoomMemberActionType：UNKNOWN=0 / JOIN=1 / LEAVE=2），未知动作不提示 */
const ACTION_BY_TYPE: Record<number, MemberChangeAction | undefined> = { 1: "join", 2: "leave" };

/** 仅为进出房提示追加设备本地时间，兼容会话内缓存的旧提示。 */
export function formatChannelMessageText(message: VoiceRoomMessage): string {
  if (message.kind !== "system" || !message.id.startsWith("member-change:")) {
    return message.text;
  }
  const date = new Date(message.sentAt);
  if (Number.isNaN(date.getTime())) {
    return message.text;
  }
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map((value) => String(value).padStart(2, "0")).join(":");
  return `${message.text} ${time}`;
}

export type ChannelMemberChangeNoticeOptions = {
  roomId: string;
  roomVersion: string;
  /** 当前登录用户：自己的进出不提示（对齐 PC 频道房：进房只出公告，退出时页面即将离开） */
  selfId: string;
  /** 在房成员表：昵称优先取成员表快照，取不到先用占位再由调用方异步补全 */
  members: { userId: string; nickname?: string; headImage?: string }[];
  /** 融云聊天室成员变更动作批次（原生事件 userId 可能是数字，函数内统一 String 归一） */
  actions: { userId?: string | number; actionType?: number }[];
  /** 当前时间（毫秒），测试可注入；缺省取系统时间 */
  now?: number;
};

export type ChannelMemberChangeNoticeResult = {
  tips: VoiceRoomMessage[];
  /** 昵称为占位的提示：调用方批量拉资料后按 messageId 原地更新昵称 */
  placeholderTips: { messageId: string; userId: string }[];
};

/**
 * 融云聊天室成员变更 → 频道大厅进出房系统提示（对齐 PC 端 noticeRoomMemberChange）：
 * 他人的 join/leave 各生成一条 kind=system 本地消息（昵称 + 动词，不进融云历史），
 * 同房间实例内同一用户同一动作去重（吸收融云重复投递，允许退出后快速重进时再次提示）；
 * 昵称取不到时用「用户{userId}」占位并归入 placeholderTips。
 */
export function buildChannelMemberChangeNotice(
  options: ChannelMemberChangeNoticeOptions,
): ChannelMemberChangeNoticeResult {
  const { roomId, roomVersion, selfId, members, actions } = options;
  const tips: VoiceRoomMessage[] = [];
  const placeholderTips: { messageId: string; userId: string }[] = [];
  for (const action of actions) {
    const userId = action.userId == null ? "" : String(action.userId);
    if (!userId || userId === selfId) {
      continue;
    }
    const changeAction = ACTION_BY_TYPE[action.actionType ?? -1];
    if (!changeAction) {
      continue;
    }
    const noticeKey = memberChangeNoticeKey(roomId, roomVersion, userId);
    if (shouldSkipMemberChangeNotice(noticeKey, changeAction)) {
      continue;
    }
    const member = members.find((entry) => entry.userId === userId);
    const nickname = member?.nickname || `用户${userId}`;
    const tip = buildMemberChangeMessage({
      roomId,
      roomVersion,
      userId,
      nickname,
      action: changeAction,
      createdAt: options.now,
    });
    tips.push(member?.headImage ? { ...tip, avatar: member.headImage } : tip);
    if (!member?.nickname) {
      placeholderTips.push({ messageId: tip.id, userId });
    }
  }
  return { tips, placeholderTips };
}
