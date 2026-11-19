/**
 * 俱乐部「接待派单」统一流程（对齐 PC useCustomerDispatch）
 *
 * 1. 不在任何开黑房 → 创建开黑房并自动呼叫接待；
 * 2. 已在开黑房 → 二次确认后退出/解散当前房间，再创建开黑房并自动呼叫接待。
 */
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { useCallback, useRef } from "react";

import { useAppConfirm } from "@/shared/ui/app-confirm";

import {
    ensureRealNameBeforeVoiceRoomEnter,
    promptSelfRealNameIfNeeded,
} from "./ensure-real-name-before-enter";
import { exitOccupiedVoiceRoom } from "./exit-voice-room";
import { navigateToVoiceRoom } from "./navigate-voice-room";
import { getOccupiedVoiceRoom } from "./voice-room-device";
import { useVoiceRoomSessionStore } from "./voice-room-session";
import { resolveVoiceRoomId, voiceRoomApi } from "./voice-room.api";

export function useCustomerDispatch() {
  const dispatchingRef = useRef(false);

  const dispatch = useCallback(
    async (options?: { clubId?: string | number | null }) => {
      const { accessToken, user } = useAuthStore.getState();
      if (!accessToken) {
        showToast("请先登录");
        return;
      }
      if (!(await ensureRealNameBeforeVoiceRoomEnter())) {
        return;
      }
      if (dispatchingRef.current) return;
      dispatchingRef.current = true;

      try {
        const clubId = options?.clubId;
        const joined = await getOccupiedVoiceRoom(accessToken);
        const joinedId = resolveVoiceRoomId(joined);

        if (joined && joinedId) {
          const confirmed = await confirmExitRoomForDispatch();
          if (!confirmed) return;

          const sessionRoom = useVoiceRoomSessionStore.getState().activeRoom;
          const roomToExit = {
            roomId: joinedId,
            roomVersion: joined.roomVersion ?? sessionRoom?.roomVersion ?? "1",
            creatorUserId: joined.creatorUserId ?? sessionRoom?.creatorUserId,
            rongChatroomId:
              joined.rongChatroomId ?? sessionRoom?.rongChatroomId,
          };
          await exitOccupiedVoiceRoom(
            roomToExit,
            String(user?.id ?? ""),
            accessToken,
          );
        }

        const nickname = user?.nickname || "我";
        const room = await voiceRoomApi.createRoom(
          `${nickname}的语音房`,
          accessToken,
          clubId != null && clubId !== "" ? clubId : undefined,
        );
        const roomId = resolveVoiceRoomId(room);
        if (!roomId) throw new Error("创建开黑房失败，请稍后重试");

        navigateToVoiceRoom({
          id: roomId,
          ...(room.roomVersion != null ? { v: String(room.roomVersion) } : {}),
          callService: "1",
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "接待派单失败，请稍后重试";
        if (await promptSelfRealNameIfNeeded(message)) {
          return;
        }
        showToast(message);
      } finally {
        dispatchingRef.current = false;
      }
    },
    [],
  );

  return { dispatch };
}

function confirmExitRoomForDispatch(): Promise<boolean> {
  return useAppConfirm.getState().confirm({
    title: "提示",
    message: "已在开黑房中，客服派单需先退出或解散当前房间，是否继续",
    cancelText: "取消",
    confirmText: "继续",
  });
}
