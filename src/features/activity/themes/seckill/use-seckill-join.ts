import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";

import { ApiError } from "@/core/network/api-client";
import type { ComputedActivityResult } from "@/features/activity/activity-status";
import { publishActivity } from "@/features/activity/api/activity.api";
import type { ActivityDetail } from "@/features/activity/api/activity.types";
import { fetchActiveQuickMatch, fetchQuickMatchDetail } from "@/features/match/api/match.api";
import {
  isQuickMatchActive,
  type QuickMatchRequestDetail,
} from "@/features/match/api/match.types";
import { openAuditionRoom } from "@/features/match/enter-audition-room";
import { isExistingDispatchConflictMessage } from "@/features/match/existing-dispatch-hint";
import {
  ensureRealNameBeforeVoiceRoomEnter,
  promptSelfRealNameIfNeeded,
} from "@/features/voice-room/ensure-real-name-before-enter";
import { exitVoiceRoom } from "@/features/voice-room/exit-voice-room";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { ensureVoiceDevice } from "@/features/voice-room/voice-room-device";
import {
  resolveVoiceRoomId,
  voiceRoomApi,
} from "@/features/voice-room/voice-room.api";
import type { VoiceRoomDetail } from "@/features/voice-room/voice-room.types";
import { requireLogin } from "@/shared/navigation/require-login";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";

/** 与后端 BussinessException info 精确一致（禁止包含匹配） */
const THREE_ELEMENT_REQUIRED_MESSAGE = "未完成三要素认证";
const FACE_VERIFY_REQUIRED_MESSAGE = "未完成人脸认证";
const REAL_PERSON_VERIFY_TITLE = "需实人认证";
const REAL_PERSON_VERIFY_MESSAGE = "参与活动前请先完成实人认证";
const CANCEL_TEXT = "取消";
const GO_VERIFY_TEXT = "去认证";

/** 恢复进匹配中页（对齐 useRestoreActiveMatch 参数） */
function goMatchingFromActive(active: QuickMatchRequestDetail) {
  router.replace({
    pathname: "/match/matching/[requestNo]",
    params: {
      requestNo: active.requestNo,
      ...(active.expireTime ? { expireTime: active.expireTime } : {}),
      ...(active.gameId && active.gameName
        ? {
            gameId: String(active.gameId),
            gameName: active.gameName,
          }
        : {}),
    },
  });
}

/** 弹「需实人认证」确认；确认后执行跳转。 */
async function confirmGoRealPersonVerify(onConfirm: () => void): Promise<void> {
  const goVerify = await useAppConfirm.getState().confirm({
    title: REAL_PERSON_VERIFY_TITLE,
    message: REAL_PERSON_VERIFY_MESSAGE,
    cancelText: CANCEL_TEXT,
    confirmText: GO_VERIFY_TEXT,
  });
  if (goVerify) {
    onConfirm();
  }
}

/**
 * 处理活动参与的三要素/人脸缺口（纯未实名交给 promptSelfRealNameIfNeeded）。
 * @returns true 已处理（调用方勿再 Toast）
 */
async function handleActivityRealPersonVerifyGap(message: string): Promise<boolean> {
  // 三要素缺口：确认后进实名页，成功后由实名页 continueToFace 续人脸。
  if (message === THREE_ELEMENT_REQUIRED_MESSAGE) {
    await confirmGoRealPersonVerify(() => {
      router.push({
        pathname: "/real-name-verification",
        params: { continueToFace: "1" },
      });
    });
    return true;
  }
  // 仅缺人脸：确认后直接进人脸认证页。
  if (message === FACE_VERIFY_REQUIRED_MESSAGE) {
    await confirmGoRealPersonVerify(() => {
      // typedRoutes 生成滞后时 /face-verification 可能尚未入库，运行时路由文件已存在
      router.push("/face-verification" as Href);
    });
    return true;
  }
  return false;
}

function isSeckillActiveMatching(
  active: QuickMatchRequestDetail | null | undefined,
  activityCode: string,
): active is QuickMatchRequestDetail {
  if (!active || !isQuickMatchActive(active)) {
    return false;
  }
  if (active.publishSource !== "ACTIVITY") {
    return false;
  }
  return active.activityCode === activityCode;
}

/** 对齐 PC：频道房不按「房主关闭」文案处理 */
function isPersonalRoomOwner(current: VoiceRoomDetail, selfId: string): boolean {
  return (
    current.roomType !== "CHANNEL" &&
    String(current.creatorUserId ?? "") === selfId
  );
}

function confirmSeckillRoomSwitch(current: VoiceRoomDetail): Promise<boolean> {
  const selfId = String(useAuthStore.getState().user?.id || "");
  const owner = isPersonalRoomOwner(current, selfId);

  return useAppConfirm.getState().confirm({
    title: "切换语聊房",
    message: owner
      ? "参与活动将关闭你创建的语聊房，房内其他成员也将退出，是否继续？"
      : "参与活动将退出当前语聊房，并进入试音房，是否继续？",
    cancelText: "取消",
    confirmText: "继续",
  });
}

/**
 * 参与秒杀 / 恢复进试音房前：先交接跨设备占用，再确认退出本设备语聊房（对齐 PC seckill dispatch）。
 * joined/current 只返回本会话归属，其他设备占用必须先走设备交接，否则后端建房会报「其他设备使用」。
 * @returns true 可继续发布/进房；false 已取消或退房失败
 */
export async function leaveCurrentRoomIfNeeded(token: string, targetRoomId?: string | null): Promise<boolean> {
  try {
    await ensureVoiceDevice(token);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "语音设备状态查询失败，请重试";
    showToast(message);
    return false;
  }

  let joined: VoiceRoomDetail | null;
  try {
    joined = await voiceRoomApi.getJoinedRoom(token);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "查询语聊房状态失败，请重试";
    showToast(message);
    return false;
  }

  if (!joined) {
    return true;
  }

  const joinedId = resolveVoiceRoomId(joined);
  if (!joinedId) {
    return true;
  }

  if (targetRoomId && joinedId === String(targetRoomId)) {
    return true;
  }

  const selfId = String(useAuthStore.getState().user?.id || "");
  if (String(joined.serviceUserId ?? "") === selfId) {
    showToast("你正在当前房间接待，请先结束当前接待后再参与活动");
    return false;
  }

  if (!(await confirmSeckillRoomSwitch(joined))) {
    return false;
  }

  const sessionRoom = useVoiceRoomSessionStore.getState().activeRoom;
  try {
    await exitVoiceRoom(
      {
        roomId: joinedId,
        roomVersion: joined.roomVersion ?? sessionRoom?.roomVersion ?? "1",
        creatorUserId: joined.creatorUserId ?? sessionRoom?.creatorUserId,
        rongChatroomId: joined.rongChatroomId ?? sessionRoom?.rongChatroomId,
      },
      selfId,
      token,
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "暂时无法退出当前语聊房，请稍后重试";
    showToast(message);
    return false;
  }

  const remained = await voiceRoomApi.getJoinedRoom(token).catch(() => null);
  const remainedId = resolveVoiceRoomId(remained);
  if (remained && remainedId && remainedId === joinedId) {
    showToast("暂时无法退出当前语聊房，请稍后重试");
    return false;
  }

  return true;
}

async function resumeFromActive(active: QuickMatchRequestDetail, token: string) {
  if (active.needVoice === false) {
    goMatchingFromActive(active);
    return;
  }
  const request = await fetchQuickMatchDetail(active.requestNo, token);
  if (!(await leaveCurrentRoomIfNeeded(token, request.roomId))) {
    return;
  }
  const entered = await openAuditionRoom(active.requestNo, token, {
    expireTime: active.expireTime || undefined,
  });
  if (!entered) {
    goMatchingFromActive(active);
  }
}

export const seckillActiveMatchQueryKey = (activityCode: string) =>
  ["activity", "seckill", "active-match", activityCode] as const;

/**
 * 秒杀活动参与：防重 → 登录 → 实名 →（确认退房）→ 发布派单 → 进试音房（含已有派单冲突恢复）。
 * 进入页时查询进行中活动派单，命中则展示「排单中」并可恢复进房。
 */
export function useSeckillJoin(
  detail: ActivityDetail,
  computed: ComputedActivityResult | null,
) {
  const token = useAuthStore((state) => state.accessToken);
  const [publishing, setPublishing] = useState(false);
  const [resuming, setResuming] = useState(false);

  const activeQuery = useQuery({
    queryKey: [...seckillActiveMatchQueryKey(detail.activityCode), token ?? ""],
    queryFn: ({ signal }) => {
      if (!token) {
        return Promise.resolve(null);
      }
      return fetchActiveQuickMatch(token, signal);
    },
    enabled: Boolean(token),
    // 覆盖全局 30s staleTime：参与后再次进入必须重拉，避免沿用首次进入的 null 缓存。
    staleTime: 0,
    refetchOnMount: "always",
  });

  const activeMatch = useMemo(() => {
    const active = activeQuery.data ?? null;
    return isSeckillActiveMatching(active, detail.activityCode) ? active : null;
  }, [activeQuery.data, detail.activityCode]);

  const isMatching = Boolean(activeMatch);

  const handleResumeMatching = useCallback(async () => {
    if (!activeMatch || !token || resuming) {
      return;
    }
    setResuming(true);
    try {
      await resumeFromActive(activeMatch, token);
    } catch (error) {
      const message = error instanceof Error ? error.message : "进入排单失败，请重试";
      showToast(message);
    } finally {
      setResuming(false);
    }
  }, [activeMatch, resuming, token]);

  const handleJoin = useCallback(async () => {
    if (!computed || publishing || isMatching) {
      return;
    }
    if (computed.status !== "ACTIVE") {
      return;
    }
    // 登录判断只走 requireLogin（未登录会跳登录页）；!token 仅为通过后的类型收窄。
    if (!requireLogin() || !token) {
      return;
    }
    if (!(await ensureRealNameBeforeVoiceRoomEnter())) {
      return;
    }
    if (!(await leaveCurrentRoomIfNeeded(token))) {
      return;
    }
    setPublishing(true);
    try {
      const result = await publishActivity(detail.activityId, token);
      // 清掉进页时可能缓存的 null，再次进入活动页才能命中「派单中」。
      void activeQuery.refetch();
      // roomId 为空时 openAuditionRoom 内部走 ensure 兜底分支。
      await openAuditionRoom(result.requestNo, token, {
        expireTime: result.expireTime || undefined,
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "NOT_LOGGED_IN") {
        requireLogin();
        return;
      }
      const message = error instanceof Error ? error.message : "参与活动失败，请重试";
      if (await promptSelfRealNameIfNeeded(message)) {
        return;
      }
      if (await handleActivityRealPersonVerifyGap(message)) {
        return;
      }
      // 已有未过期派单：查 active → ensure 进试音房；进房失败再回退匹配中页。
      if (isExistingDispatchConflictMessage(message)) {
        try {
          const active = await fetchActiveQuickMatch(token);
          if (active && isQuickMatchActive(active)) {
            await resumeFromActive(active, token);
            void activeQuery.refetch();
            return;
          }
        } catch {
          // 恢复查询失败则落回原错误文案
        }
      }
      showToast(message);
    } finally {
      setPublishing(false);
    }
  }, [activeQuery, computed, detail.activityId, isMatching, publishing, token]);

  const joinable = computed?.status === "ACTIVE" && !publishing && !isMatching;

  return {
    publishing,
    joinable,
    handleJoin,
    isMatching,
    activeMatch,
    resuming,
    handleResumeMatching,
  };
}
