import { useAuthStore } from "@esports/auth";
import { router, type Href } from "expo-router";
import { useCallback, useState } from "react";

import { ApiError } from "@/core/network/api-client";
import type { ComputedActivityResult } from "@/features/activity/activity-status";
import { publishActivity } from "@/features/activity/api/activity.api";
import type { ActivityDetail } from "@/features/activity/api/activity.types";
import { fetchActiveQuickMatch } from "@/features/match/api/match.api";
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

/**
 * 秒杀活动参与：防重 → 登录 → 实名门禁 → 发布派单 → 进试音房
 * （含未实名确认、三要素/人脸分流、已有派单冲突恢复）。
 */
export function useSeckillJoin(
  detail: ActivityDetail,
  computed: ComputedActivityResult | null,
) {
  const token = useAuthStore((state) => state.accessToken);
  const [publishing, setPublishing] = useState(false);

  const handleJoin = useCallback(async () => {
    if (!computed || publishing) {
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
    setPublishing(true);
    try {
      const result = await publishActivity(detail.activityId, token);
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
            if (active.needVoice === false) {
              goMatchingFromActive(active);
              return;
            }
            const entered = await openAuditionRoom(active.requestNo, token, {
              expireTime: active.expireTime || undefined,
            });
            if (!entered) {
              goMatchingFromActive(active);
            }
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
  }, [computed, detail.activityId, publishing, token]);

  const joinable = computed?.status === "ACTIVE" && !publishing;

  return { publishing, joinable, handleJoin };
}
