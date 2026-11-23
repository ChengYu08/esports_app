import { ensureVoiceDevice, getOccupiedVoiceRoom } from "./voice-room-device";
/**
 * 私信组队房邀请卡进房：始终查 joined/current；同 roomId 直进；其他房确认后 exit 再进。
 */
import { useAuthStore } from "@esports/auth";

import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";

import {
    ensureRealNameBeforeVoiceRoomEnter,
    promptSelfRealNameIfNeeded,
} from "./ensure-real-name-before-enter";
import { exitOccupiedVoiceRoom } from "./exit-voice-room";
import { navigateToVoiceRoom } from "./navigate-voice-room";
import { useVoiceRoomSessionStore } from "./voice-room-session";
import { resolveVoiceRoomId, voiceRoomApi } from "./voice-room.api";
import type { VoiceRoomDetail } from "./voice-room.types";

export type EnterRoomFromInviteResult =
  | { status: "cancelled" }
  | { status: "failed"; message: string }
  | { status: "entered" };

const pendingInviteKeys = new Set<string>();

function isSameRoomId(
  joined: VoiceRoomDetail | null | undefined,
  targetRoomId: string,
): boolean {
  if (!joined) return false;
  const joinedId = resolveVoiceRoomId(joined);
  return Boolean(joinedId) && joinedId === targetRoomId;
}

function confirmRoomSwitch(current: VoiceRoomDetail): Promise<boolean> {
  const selfId = String(useAuthStore.getState().user?.id || "");
  const isOwner = String(current.creatorUserId ?? "") === selfId;
  const roomName = current.roomName || "当前";
  const leaveAction = isOwner ? "解散" : "退出";

  return useAppConfirm.getState().confirm({
    title: "切换组队房",
    message: `切换将${leaveAction}「${roomName}」并进入目标组队房，是否继续？`,
    cancelText: "取消",
    confirmText: "进入",
  });
}

function canSwitchFromCurrentRoom(current: VoiceRoomDetail): boolean {
  const selfId = String(useAuthStore.getState().user?.id || "");
  if (String(current.serviceUserId ?? "") === selfId) {
    showToast("你正在当前房间接待，请先结束当前接待后再进入");
    return false;
  }
  return true;
}

async function leaveCurrentForInvite(
  current: VoiceRoomDetail,
  targetRoomId: string,
  token: string,
) {
  const latestCurrent = await getOccupiedVoiceRoom(token);
  if (isSameRoomId(latestCurrent, targetRoomId)) return;
  if (!latestCurrent) return;

  const expectedId = resolveVoiceRoomId(current);
  const latestId = resolveVoiceRoomId(latestCurrent);
  if (!expectedId || !latestId || latestId !== expectedId) {
    throw new Error("当前组队房已发生变化，请确认后重试");
  }

  const sessionRoom = useVoiceRoomSessionStore.getState().activeRoom;
  const userId = String(useAuthStore.getState().user?.id || "");
  await exitOccupiedVoiceRoom(
    {
      roomId: latestId,
      roomVersion: latestCurrent.roomVersion ?? sessionRoom?.roomVersion ?? "1",
      creatorUserId: latestCurrent.creatorUserId ?? sessionRoom?.creatorUserId,
      rongChatroomId:
        latestCurrent.rongChatroomId ?? sessionRoom?.rongChatroomId,
    },
    userId,
    token,
  );

  const remained = await getOccupiedVoiceRoom(token);
  if (remained && !isSameRoomId(remained, targetRoomId)) {
    throw new Error("暂时无法退出当前组队房，请稍后重试");
  }
}

function navigateToInviteRoom(roomId: string, roomVersion: string) {
  navigateToVoiceRoom({ id: roomId, v: roomVersion });
}

export async function enterRoomFromInvite(
  roomId: string,
  roomVersion: string,
): Promise<EnterRoomFromInviteResult> {
  const key = `${roomId}_${roomVersion}`;
  if (pendingInviteKeys.has(key)) return { status: "cancelled" };
  pendingInviteKeys.add(key);

  try {
    const { accessToken } = useAuthStore.getState();
    if (!accessToken) {
      showToast("请先登录");
      return { status: "failed", message: "请先登录" };
    }
    if (!(await ensureRealNameBeforeVoiceRoomEnter())) {
      return { status: "cancelled" };
    }
    if (!roomId) {
      showToast("房间信息不完整");
      return { status: "failed", message: "房间信息不完整" };
    }

    let targetVersion = roomVersion;
    try {
      const detail = await voiceRoomApi.getDetail(roomId, accessToken);
      // roomStatus：1 开启，0 关闭（对齐 PC）
      if (!detail || !resolveVoiceRoomId(detail) || detail.roomStatus !== 1) {
        showToast("组队房已关闭");
        return { status: "failed", message: "组队房已关闭" };
      }
      targetVersion = String(detail.roomVersion);
      // 对齐 PC：链接 v 与当前实例不一致则邀请已失效
      if (roomVersion && String(detail.roomVersion) !== String(roomVersion)) {
        showToast("该邀请已失效");
        return { status: "failed", message: "该邀请已失效" };
      }
      // 对齐 PC：进房前只读检查踢人封禁
      const kicked = await voiceRoomApi.isVoiceRoomKicked(
        roomId,
        detail.roomVersion ?? roomVersion,
        accessToken,
      );
      if (kicked) {
        const message = "你已被移出房间，暂不可重新进入";
        showToast(message);
        return { status: "failed", message };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "组队房已关闭";
      if (await promptSelfRealNameIfNeeded(message)) {
        return { status: "failed", message };
      }
      showToast(message);
      return { status: "failed", message };
    }

    let joined: VoiceRoomDetail | null;
    try {
      joined = await getOccupiedVoiceRoom(accessToken);
      if (!joined || isSameRoomId(joined, roomId)) {
        await ensureVoiceDevice(accessToken, {
          id: roomId,
          roomVersion: targetVersion,
        });
        navigateToInviteRoom(roomId, targetVersion);
        return { status: "entered" };
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "查询组队房状态失败，请重试";
      showToast(message);
      return { status: "failed", message };
    }

    if (!canSwitchFromCurrentRoom(joined)) {
      return { status: "cancelled" };
    }
    if (!(await confirmRoomSwitch(joined))) {
      return { status: "cancelled" };
    }

    try {
      await leaveCurrentForInvite(joined, roomId, accessToken);
      await ensureVoiceDevice(accessToken, {
        id: roomId,
        roomVersion: targetVersion,
      });
      navigateToInviteRoom(roomId, targetVersion);
      return { status: "entered" };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "暂时无法进入组队房，请稍后重试";
      showToast(message);
      return { status: "failed", message };
    }
  } finally {
    pendingInviteKeys.delete(key);
  }
}
