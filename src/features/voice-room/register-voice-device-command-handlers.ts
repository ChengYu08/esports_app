import { logger } from '@/core/logging/logger';
import { useAuthStore } from '@esports/auth';
import { PLATFORM_NOTICE_USER_ID } from '@/features/message/rongcloud-commands';
import { registerRongCommandHandler } from '@/features/message/rong-command-dispatch/rong-command-registry';

import { refreshVoiceDevice } from './voice-room-device';
import { useVoiceRoomSessionStore } from './voice-room-session';

/** 归属通知只唤醒实时核对，不能凭迟到消息直接退出当前连接。 */
export function registerVoiceDeviceCommandHandlers(): () => void {
  return registerRongCommandHandler({
    id: 'voice-device',
    handle(command, ctx) {
      if (command.name !== 'VOICE_SESSION_CHANGED' || command.senderId !== PLATFORM_NOTICE_USER_ID
          || String(command.data.targetUserId ?? '') !== ctx.userId
          || !(Number(command.data.expireAt) > Date.now())) {
        return;
      }
      const state = useVoiceRoomSessionStore.getState();
      const local = state.activeRoom || state.joiningRoom;
      const token = useAuthStore.getState().accessToken;
      if (!token || !local || local.roomId !== String(command.data.roomId)
          || String(local.roomVersion) !== String(command.data.roomVersion)) {
        return;
      }
      refreshVoiceDevice(token).catch((error) => {
        logger.warn('voice_device.release_failed', { error });
      });
    },
  });
}
