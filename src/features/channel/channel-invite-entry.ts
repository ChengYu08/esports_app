import { useAuthStore } from "@esports/auth";

import { useAppConfirm } from "@/shared/ui/app-confirm";
import { exitVoiceRoom } from "@/features/voice-room/exit-voice-room";
import { leaveVoiceChatRoom } from "@/features/voice-room/voice-room-rongcloud";
import { leaveVoiceRtc, muteVoiceRtc } from "@/features/voice-room/voice-room-rtc";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { voiceRoomApi } from "@/features/voice-room/voice-room.api";

import { beginChannelMediaExit } from "./channel-media-exit";

/**
 * 频道邀请卡进入前的在房会话处理（对齐 PC 端 useChannelRoomEntry.confirmSwitch 语义）：
 * 无在房 / 目标即当前房 → 直接放行（大厅按在房恢复，不重复退进）；
 * 在其它频道房 → 免确认切换（对齐 PC「频道房之间切换免确认」），静音并退房、清本地 RTC/IM（与 switchRoom 同序）；
 * 在个人语聊房 → 对齐 PC 端确认文案，确认后经 exitVoiceRoom 退出（房主自动走解散）。
 * 频道房的服务端退房失败不阻断切换（残留由大厅进房流程重试退出）；个人房退出失败则中止导航。
 * 返回 false 表示用户取消，抛错表示退出失败，两种都不导航。
 */
export async function leaveActiveRoomForChannelInvite(targetRoomId: string): Promise<boolean> {
  const active = useVoiceRoomSessionStore.getState().activeRoom;
  if (!active || active.roomId === targetRoomId) {
    return true;
  }
  const token = useAuthStore.getState().accessToken;
  if (!token) {
    // 未登录时不在预处理里退房，交给大厅页的登录引导流程
    return true;
  }
  if (active.roomType === "CHANNEL") {
    // 大厅里可能仍有在途的进房、续期、切角色与重连：退出意图先行，避免它们在切房过程中重建连接
    beginChannelMediaExit();
    muteVoiceRtc(true);
    await Promise.allSettled([
      voiceRoomApi.leave(active.roomId, active.roomVersion, token),
      leaveVoiceRtc(),
      active.rongChatroomId ? leaveVoiceChatRoom(active.rongChatroomId) : Promise.resolve(),
    ]);
    // 退房请求期间会话可能已被别的房间实例替换：按房间实例判断（会话对象会被多端同步整体替换），
    // 不能清理或覆盖后来的会话
    const current = useVoiceRoomSessionStore.getState().activeRoom;
    if (current && (current.roomId !== active.roomId || current.roomVersion !== active.roomVersion)) {
      return false;
    }
    if (current) {
      useVoiceRoomSessionStore.getState().clearActiveRoom(active.roomId);
    }
    return true;
  }
  const userId = String(useAuthStore.getState().user?.id || "");
  const isOwner = String(active.creatorUserId ?? "") === userId;
  const confirmed = await useAppConfirm.getState().confirm({
    title: "切换语聊房",
    message: isOwner
      ? "进入频道将关闭你创建的语聊房，房内其他成员也将退出，是否继续？"
      : "进入频道将退出当前语聊房，是否继续？",
    confirmText: isOwner ? "关闭并进入" : "退出并进入",
    cancelText: "取消",
  });
  if (!confirmed) {
    return false;
  }
  try {
    await exitVoiceRoom(
      {
        roomId: active.roomId,
        roomVersion: active.roomVersion,
        creatorUserId: active.creatorUserId,
        rongChatroomId: active.rongChatroomId,
      },
      userId,
      token,
    );
  } catch (cause) {
    throw new Error(cause instanceof Error ? cause.message : "暂时无法退出当前语聊房，请稍后重试");
  }
  return true;
}
