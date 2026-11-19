import type { RongCommand } from '@/features/message/rongcloud-command';
import { leaveVoiceRtc } from './voice-room-rtc';
import { leaveVoiceChatRoom } from './voice-room-rongcloud';
import { isVoiceRoomIntentionalExit, useVoiceRoomSessionStore, type ActiveVoiceRoom } from './voice-room-session';

async function dismissKickedRoom(room: ActiveVoiceRoom, notify: () => void) {
  // 服务端已移除成员或销毁聊天室，不再重复调用业务离开/解散接口。
  // 会话同步清空，避免重复事件或延迟完成的进房流程恢复旧房间。
  const cleanup = Promise.allSettled([leaveVoiceRtc(), leaveVoiceChatRoom(room.rongChatroomId)]);
  useVoiceRoomSessionStore.setState({ activeRoom: null, joiningRoom: null, lastKickedRoom: room, microphoneMuted: true });
  // 房间页面可能同时挂着成员、聊天等原生 Modal。等待两次 UI 提交后再展示
  // 全局提示，确保这些原生窗口已随房间页面完成卸载，避免 iOS 呈现竞争。
  requestAnimationFrame(() => {
    requestAnimationFrame(notify);
  });
  const results = await cleanup;
  results.forEach((result) => {
    if (result.status === 'rejected') console.warn('[voice-room] kicked cleanup failed', result.reason);
  });
}

export async function handleVoiceRoomKicked(
  command: RongCommand, userId: string, notify: () => void, now = Date.now(),
) {
  if (!userId || command.name !== 'ROOM_KICKED' || command.senderId !== '50000000'
    || String(command.data.targetUserId ?? '') !== userId) return;
  const banUntil = Number(command.data.banUntil);
  if (!Number.isFinite(banUntil) || banUntil <= now) return;
  const { activeRoom, joiningRoom } = useVoiceRoomSessionStore.getState();
  const room = joiningRoom || activeRoom;
  if (!room || room.roomId !== String(command.data.roomId)
    || room.roomVersion !== String(command.data.roomVersion)) return;
  await dismissKickedRoom(room, notify);
}

export async function handleVoiceRoomBlocked(
  event: { chatroomId?: string; userIdList?: string[] }, userId: string, notify: () => void,
) {
  if (!userId || !event.userIdList?.includes(userId)) return;
  const { activeRoom, joiningRoom } = useVoiceRoomSessionStore.getState();
  const room = joiningRoom || activeRoom;
  if (!room || room.rongChatroomId !== event.chatroomId) return;
  await dismissKickedRoom(room, notify);
}

export async function handleVoiceRoomDestroyed(chatroomId: string, notify: () => void) {
  if (!chatroomId) {
    return;
  }
  const { activeRoom, joiningRoom } = useVoiceRoomSessionStore.getState();
  const room = joiningRoom || activeRoom;
  if (!room || room.rongChatroomId !== chatroomId) {
    return;
  }
  if (isVoiceRoomIntentionalExit(room)) {
    return;
  }
  await dismissKickedRoom(room, notify);
}
