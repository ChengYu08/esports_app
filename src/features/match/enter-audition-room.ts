import { router } from "expo-router";

import {
    ensureAuditionRoom,
    fetchQuickMatchDetail,
} from "@/features/match/api/match.api";
import {
    ensureRealNameBeforeVoiceRoomEnter,
    promptSelfRealNameIfNeeded,
} from "@/features/voice-room/ensure-real-name-before-enter";
import { exitOccupiedVoiceRoom } from "@/features/voice-room/exit-voice-room";
import {
    ensureVoiceDevice,
    getOccupiedVoiceRoom,
} from "@/features/voice-room/voice-room-device";
import { resolveVoiceRoomId } from "@/features/voice-room/voice-room.api";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";

type AuditionRoomGame = { id: string; name: string; iconUrl?: string };

type OpenAuditionRoomOptions = {
  expireTime?: string;
  game?: AuditionRoomGame | null;
};

/** 发布后进试音房：ensure 取最新房间实例后 replace 进入（对齐 PC useQuickMatchRoomFlow） */
export async function openAuditionRoom(
  requestNo: string,
  token: string,
  options: OpenAuditionRoomOptions = {},
): Promise<boolean> {
  if (!(await ensureRealNameBeforeVoiceRoomEnter())) {
    return false;
  }
  const { expireTime, game } = options;
  try {
    const request = await fetchQuickMatchDetail(requestNo, token);
    if (
      request.status !== "MATCHING" ||
      !request.needVoice ||
      (request.buyerUserId &&
        String(request.buyerUserId) !==
          String(useAuthStore.getState().user?.id))
    ) {
      throw new Error("需求已结束或不需要试音");
    }
    const current = await getOccupiedVoiceRoom(token);
    const currentId = resolveVoiceRoomId(current);
    if (current && currentId && currentId !== String(request.roomId)) {
      const userId = String(useAuthStore.getState().user?.id ?? "");
      const owner = String(current.creatorUserId) === userId;
      const confirmed = await useAppConfirm.getState().confirm({
        title: "进入试音房",
        message: owner
          ? "进入试音房将关闭你创建的当前开黑房，原设备语音和房内其他成员也将退出，是否继续？"
          : "进入试音房将退出当前开黑房及原设备语音，是否继续？",
        confirmText: "继续进入",
        cancelText: "取消",
      });
      if (!confirmed) {
        return false;
      }
      await exitOccupiedVoiceRoom(
        {
          roomId: currentId,
          roomVersion: current.roomVersion,
          creatorUserId: current.creatorUserId,
          rongChatroomId: current.rongChatroomId,
        },
        userId,
        token,
      );
    }
    const room = await ensureAuditionRoom(requestNo, token);
    const roomId = resolveVoiceRoomId(room) || room.id;
    if (!roomId) {
      throw new Error("试音房信息不存在");
    }
    const roomVersion = room.roomVersion;
    if (roomVersion === undefined) {
      throw new Error("试音房版本信息不存在");
    }
    await ensureVoiceDevice(token, { id: roomId, roomVersion });
    const params = {
      id: roomId,
      v: String(roomVersion),
      scene: "audition",
      requestNo,
      ...(expireTime ? { expireTime } : {}),
      ...(game?.id && game.name
        ? {
            gameId: game.id,
            gameName: game.name,
            ...(game.iconUrl ? { gameIconUrl: game.iconUrl } : {}),
          }
        : {}),
    };
    router.replace({ pathname: "/voice-room/[id]", params });
    return true;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "暂时无法进入试音房，请稍后重试";
    if (await promptSelfRealNameIfNeeded(message)) {
      return false;
    }
    showToast(
      error instanceof Error
        ? `派单已发布，但${error.message}`
        : "派单已发布，但暂时无法进入试音房，请稍后重试",
    );
    return false;
  }
}
