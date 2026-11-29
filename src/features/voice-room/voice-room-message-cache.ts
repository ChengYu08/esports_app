import { mergeOrderInvites } from '@/shared/messages/merge-order-invites';
import { dedupeQuickMatchRoomShares } from '@/features/message/quick-match-room-share-message';

import type { VoiceRoomMessage } from './voice-room.types';

/** 每个房间保留最近的消息，限制长时间使用的内存占用。 */
const MAX_CACHED_MESSAGES = 500;

/**
 * 语聊房消息会话级缓存（chatroomId → 消息列表）。
 *
 * 屏内消息列表是组件 state，最小化（返回其他页面）会卸载屏组件导致记录丢失；
 * 而融云 getChatRoomMessages 依赖聊天室消息云存储（需服务端开通）。
 * 因此消息在模块层按聊天室缓存：屏内 setMessages 同步写入，融云分发层在
 * 屏幕卸载期间持续追加，重进房间时整体恢复。真正退房（leaveVoiceChatRoom）时清空。
 */
const chatroomMessages = new Map<string, VoiceRoomMessage[]>();
const appendListeners = new Map<string, Set<(message: VoiceRoomMessage) => void>>();

export function subscribeCachedVoiceChatAppends(chatroomId: string, listener: (message: VoiceRoomMessage) => void) {
  const listeners = appendListeners.get(chatroomId) ?? new Set();
  listeners.add(listener);
  appendListeners.set(chatroomId, listeners);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      appendListeners.delete(chatroomId);
    }
  };
}

export function getCachedVoiceChatMessages(chatroomId: string): VoiceRoomMessage[] {
  return chatroomMessages.get(chatroomId) ?? [];
}

export function setCachedVoiceChatMessages(chatroomId: string, messages: VoiceRoomMessage[]) {
  const unique = dedupeQuickMatchRoomShares(messages);
  chatroomMessages.set(chatroomId, mergeOrderInvites(unique, (message) => message.orderInviteId).slice(-MAX_CACHED_MESSAGES));
}

/** 屏幕卸载期间由融云分发层调用；按消息 id 去重，防止重复投递 */
export function appendCachedVoiceChatMessage(chatroomId: string, message: VoiceRoomMessage) {
  const current = chatroomMessages.get(chatroomId) ?? [];
  const eventId = message.quickMatchShare?.eventId;
  const existing = current.find(item => item.id === message.id || (eventId && item.quickMatchShare?.eventId === eventId));
  if (existing && !(eventId && existing.id === eventId && message.id !== eventId)) {
    return;
  }
  setCachedVoiceChatMessages(chatroomId, [...current, message]);
  appendListeners.get(chatroomId)?.forEach((listener) => listener(message));
}

/** 发送回执可能在页面卸载后到达，直接替换会话缓存中的临时消息。 */
export function confirmCachedVoiceChatMessage(
  chatroomId: string,
  localId: string,
  sent: { id: string; sentAt?: number },
) {
  const current = getCachedVoiceChatMessages(chatroomId);
  const local = current.find((item) => item.id === localId);
  if (!local) {
    return undefined;
  }
  const confirmed = { ...local, id: sent.id, sentAt: sent.sentAt || local.sentAt };
  // 历史记录可能先于发送回执到达，同时移除同一条正式消息。
  setCachedVoiceChatMessages(chatroomId, current.flatMap((item) => {
    if (item.id === localId) {
      return [confirmed];
    }
    return item.id === sent.id ? [] : [item];
  }));
  return confirmed;
}

export function clearVoiceChatMessageCache(chatroomId: string) {
  chatroomMessages.delete(chatroomId);
}
