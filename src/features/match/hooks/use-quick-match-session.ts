import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import {
    cancelQuickMatch,
    ensureAuditionRoom,
    fetchActiveQuickMatch,
    fetchQuickMatchDetail,
    fetchQuickMatchGames,
    fetchQuickMatchGrabList,
} from "@/features/match/api/match.api";
import {
    applyGrabSelection,
    isQuickMatchActive,
    pruneSelectedIds,
    resolveMaxSelectableCount,
    type QuickMatchGrabItem,
    type QuickMatchRequestDetail,
} from "@/features/match/api/match.types";
import { quickMatchGamesQueryKey } from "@/features/match/hooks/use-match-form";
import { useQuickMatchEndSignals } from "@/features/match/quick-match-end-signals";
import { exitOccupiedVoiceRoom } from "@/features/voice-room/exit-voice-room";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { resolveVoiceRoomId } from "@/features/voice-room/voice-room.api";
import { parseServerDateTime } from "@/shared/time/server-date";

const POLL_INTERVAL_MS = 4000;
const DEFAULT_COUNTDOWN_SEC = 30 * 60;

export type MatchEndReason = "expired" | "cancelled" | "ended";

function formatCountdown(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function resolveExpireAtMs(expireTime?: string): number {
  const serverExpireAt = parseServerDateTime(expireTime);
  if (Number.isFinite(serverExpireAt)) return serverExpireAt;
  return Date.now() + DEFAULT_COUNTDOWN_SEC * 1000;
}

/**
 * 若有进行中需求则 replace 到匹配中页并返回 true（不自动进试音房，对齐 PC）。
 * 无进行中 / 查询失败返回 false。
 */
export async function tryRestoreActiveMatch(
  token: string,
  queryClient: QueryClient,
): Promise<boolean> {
  try {
    const active = await fetchActiveQuickMatch(token);
    if (!active || !isQuickMatchActive(active)) return false;

    let gamePayload: { id: string; name: string; iconUrl?: string } | null =
      null;
    try {
      if (active.gameId) {
        const games = await queryClient.fetchQuery({
          queryKey: quickMatchGamesQueryKey(token),
          queryFn: ({ signal }) => fetchQuickMatchGames(token, signal),
        });
        const matched = games.find((g) => g.id === active.gameId);
        if (matched) {
          gamePayload = {
            id: matched.id,
            name: matched.name,
            iconUrl: matched.iconUrl,
          };
        }
      }
    } catch {
      // 游戏信息缺失不影响进入匹配中
    }
    if (!gamePayload && active.gameId && active.gameName) {
      gamePayload = {
        id: String(active.gameId),
        name: active.gameName,
      };
    }
    const matchParams = {
      requestNo: active.requestNo,
      ...(active.expireTime ? { expireTime: active.expireTime } : {}),
      ...(gamePayload
        ? {
            gameId: gamePayload.id,
            gameName: gamePayload.name,
            ...(gamePayload.iconUrl
              ? { gameIconUrl: gamePayload.iconUrl }
              : {}),
          }
        : {}),
    };
    router.replace({
      pathname: "/match/matching/[requestNo]",
      params: matchParams,
    });
    return true;
  } catch {
    return false;
  }
}

/** 发布页：若有进行中需求则恢复到抢单中页（不自动进试音房，对齐 PC） */
export function useRestoreActiveMatch() {
  const token = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      if (!token) {
        setRestoring(false);
        return;
      }
      try {
        await tryRestoreActiveMatch(token, queryClient);
      } finally {
        if (!cancelled) setRestoring(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [queryClient, token]);

  return { restoring };
}

type UseQuickMatchSessionOptions = {
  expireTime?: string;
  onEnded?: (reason: MatchEndReason) => void;
  onGrabListUpdated?: (
    detail: QuickMatchRequestDetail,
    grabs: QuickMatchGrabItem[],
  ) => void;
};

/** 关闭关联试音房；调用方负责 catch */
async function closeAuditionRoomIfNeeded(
  requestNo: string,
  token: string,
  userId: string,
  needVoice: boolean,
): Promise<void> {
  const activeRoom = useVoiceRoomSessionStore.getState().activeRoom;
  const auditionFromSession =
    activeRoom?.scene === "audition" && activeRoom.matchRequestNo === requestNo
      ? activeRoom
      : null;
  if (!needVoice && !auditionFromSession) {
    return;
  }

  let roomToExit: {
    roomId: string;
    roomVersion: string | number;
    creatorUserId?: string | number;
    rongChatroomId?: string;
  } | null = auditionFromSession
    ? {
        roomId: auditionFromSession.roomId,
        roomVersion: auditionFromSession.roomVersion,
        creatorUserId: auditionFromSession.creatorUserId,
        rongChatroomId: auditionFromSession.rongChatroomId,
      }
    : null;

  if (!roomToExit) {
    const room = await ensureAuditionRoom(requestNo, token);
    const roomId = resolveVoiceRoomId(room) || room.id;
    if (!roomId) {
      return;
    }
    roomToExit = {
      roomId,
      roomVersion: room.roomVersion ?? "1",
      creatorUserId: room.creatorUserId ?? userId,
    };
  }

  await exitOccupiedVoiceRoom(roomToExit, userId, token);
}

/** 匹配中页：按路由 requestNo 轮询抢单列表 */
export function useQuickMatchSession(
  requestNo: string,
  options: UseQuickMatchSessionOptions = {},
) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const { expireTime, onEnded, onGrabListUpdated } = options;

  const [detail, setDetail] = useState<QuickMatchRequestDetail | null>(null);
  const [candidates, setCandidates] = useState<QuickMatchGrabItem[]>([]);
  const [selectedGrabIds, setSelectedGrabIds] = useState<string[]>([]);
  /** 选人即时镜像：toggle 需同步读取最新选中集合（避免 StrictMode 更新器内副作用） */
  const selectedGrabIdsRef = useRef<string[]>([]);
  const [countdownSec, setCountdownSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  /** 最近一次轮询中新出现的候选人 id（一次性的金色描边提示） */
  const [newCandidateIds, setNewCandidateIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  /** 建单后支付中：迟到的超时/结束信令不得清会话 */
  const [orderPending, setOrderPending] = useState(false);

  /** 支付确认中冻结选择：轮询剔除与手动改选均不生效 */
  const selectionLockedRef = useRef(false);
  const setSelectionLocked = useCallback((locked: boolean) => {
    selectionLockedRef.current = locked;
  }, []);

  const expireAtRef = useRef(0);
  const generationRef = useRef(0);
  const pollBusyRef = useRef(false);
  const detailRevisionRef = useRef(0);
  const requestNoRef = useRef(requestNo);
  const orderPendingRef = useRef(false);
  const onEndedRef = useRef(onEnded);
  const onGrabListUpdatedRef = useRef(onGrabListUpdated);
  const endedRef = useRef(false);
  const detailRef = useRef<QuickMatchRequestDetail | null>(null);
  /** 上一次轮询的候选人 id，用于 diff 出新出现的 */
  const prevGrabIdsRef = useRef<Set<string>>(new Set());
  /** 清「新陪练」标记的延时器，切换 requestNo/支付时取消 */
  const clearNewMarkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(() => {
    requestNoRef.current = requestNo;
  }, [requestNo]);

  useEffect(() => {
    orderPendingRef.current = orderPending;
  }, [orderPending]);

  useEffect(() => {
    onEndedRef.current = onEnded;
  }, [onEnded]);

  useEffect(() => {
    onGrabListUpdatedRef.current = onGrabListUpdated;
  }, [onGrabListUpdated]);

  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);

  useEffect(() => {
    selectedGrabIdsRef.current = selectedGrabIds;
  }, [selectedGrabIds]);

  const finishEnded = useCallback(
    (reason: MatchEndReason, message?: string) => {
      if (orderPendingRef.current || endedRef.current) return;
      endedRef.current = true;
      generationRef.current += 1;
      if (reason === "cancelled") {
        showToast(message || "派单已取消");
      } else if (reason === "expired") {
        showToast(message || "派单已超时自动取消");
      } else {
        showToast(message || "该派单已结束");
      }
      onEndedRef.current?.(reason);
    },
    [],
  );

  const endMatching = useCallback(
    async (reason: MatchEndReason, message?: string) => {
      if (orderPendingRef.current || endedRef.current) return;
      // TODO(临时注释): 取消/超时关闭试音房
      // if (
      //   (reason === "cancelled" || reason === "expired") &&
      //   token &&
      //   userId
      // ) {
      //   try {
      //     await closeAuditionRoomIfNeeded(
      //       requestNoRef.current,
      //       token,
      //       String(userId),
      //       Boolean(detailRef.current?.needVoice),
      //     );
      //   } catch (error) {
      //     console.warn("[match] close audition room on end failed", error);
      //   }
      // }
      finishEnded(reason, message);
    },
    [finishEnded],
  );

  // 初始化倒计时
  useEffect(() => {
    endedRef.current = false;
    generationRef.current += 1;
    expireAtRef.current = resolveExpireAtMs(expireTime);
    const sec = Math.max(
      0,
      Math.floor((expireAtRef.current - Date.now()) / 1000),
    );
    setCountdownSec(sec);
    setCandidates([]);
    setSelectedGrabIds([]);
    selectedGrabIdsRef.current = [];
    setNewCandidateIds(new Set());
    setDetail(null);
    setOrderPending(false);
    selectionLockedRef.current = false;
    prevGrabIdsRef.current = new Set();
    if (clearNewMarkTimerRef.current) {
      clearTimeout(clearNewMarkTimerRef.current);
      clearNewMarkTimerRef.current = null;
    }
    if (sec <= 0) {
      void endMatching("expired");
    }
  }, [endMatching, expireTime, requestNo]);

  const pollGrabList = useCallback(async () => {
    const no = requestNoRef.current;
    const tokenValue = token;
    if (
      !no ||
      !tokenValue ||
      pollBusyRef.current ||
      orderPendingRef.current ||
      endedRef.current
    ) {
      return;
    }
    const generation = generationRef.current;
    const detailRevision = detailRevisionRef.current;
    pollBusyRef.current = true;
    try {
      const nextDetail = await fetchQuickMatchDetail(no, tokenValue);
      if (
        generation !== generationRef.current ||
        requestNoRef.current !== no ||
        orderPendingRef.current ||
        endedRef.current
      ) {
        return;
      }
      if (detailRevision !== detailRevisionRef.current) {
        return;
      }
      detailRef.current = nextDetail;
      setDetail(nextDetail);
      if (nextDetail.expireTime) {
        const nextExpire = parseServerDateTime(nextDetail.expireTime);
        if (Number.isFinite(nextExpire)) expireAtRef.current = nextExpire;
      }
      if (!isQuickMatchActive(nextDetail)) {
        if (
          nextDetail.status === "EXPIRED" ||
          nextDetail.status === "MATCHING"
        ) {
          void endMatching("expired");
        } else {
          finishEnded("ended");
        }
        return;
      }
      const list = await fetchQuickMatchGrabList(no, tokenValue);
      if (
        generation !== generationRef.current ||
        requestNoRef.current !== no ||
        orderPendingRef.current ||
        endedRef.current
      ) {
        return;
      }
      setCandidates(list);
      // 支付确认冻结期间保持选中；否则剔除已消失候选人（ref 由 selectedGrabIds effect 同步）
      setSelectedGrabIds((prev) =>
        selectionLockedRef.current ? prev : pruneSelectedIds(prev, list),
      );

      // diff 出本次新出现的候选人，触发一次性金色描边
      const prevIds = prevGrabIdsRef.current;
      const arrivedIds = list
        .filter((item) => !prevIds.has(item.id))
        .map((item) => item.id);
      prevGrabIdsRef.current = new Set(list.map((item) => item.id));
      if (clearNewMarkTimerRef.current) {
        clearTimeout(clearNewMarkTimerRef.current);
        clearNewMarkTimerRef.current = null;
      }
      if (arrivedIds.length > 0) {
        setNewCandidateIds(new Set(arrivedIds));
        clearNewMarkTimerRef.current = setTimeout(() => {
          clearNewMarkTimerRef.current = null;
          setNewCandidateIds(new Set());
        }, 1500);
      } else {
        setNewCandidateIds(new Set());
      }
      if (detailRevision === detailRevisionRef.current) {
        onGrabListUpdatedRef.current?.(nextDetail, list);
      }
    } catch {
      // 网络失败保留视图，等待下次轮询
    } finally {
      pollBusyRef.current = false;
    }
  }, [endMatching, finishEnded, token]);

  // 倒计时
  useEffect(() => {
    if (!requestNo || orderPending || endedRef.current) return;
    const timer = setInterval(() => {
      if (orderPendingRef.current || endedRef.current) return;
      const sec = Math.max(
        0,
        Math.floor((expireAtRef.current - Date.now()) / 1000),
      );
      setCountdownSec(sec);
      if (sec <= 0) void endMatching("expired");
    }, 1000);
    return () => clearInterval(timer);
  }, [endMatching, orderPending, requestNo]);

  // 返回选人页立即更新名单，离开页面停止轮询。
  useFocusEffect(
    useCallback(() => {
      if (!requestNo || !token || orderPending) {
        return;
      }
      pollGrabList();
      const timer = setInterval(() => {
        pollGrabList();
      }, POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [orderPending, pollGrabList, requestNo, token]),
  );

  // 服务端超时/取消信令（QUICK_MATCH_EXPIRED / QUICK_MATCH_CANCELLED）
  useEffect(() => {
    if (!requestNo) return;
    const pendingSignal = useQuickMatchEndSignals.getState().consume(requestNo);
    if (pendingSignal && !orderPendingRef.current && !endedRef.current) {
      void endMatching(pendingSignal);
    }
    return useQuickMatchEndSignals.subscribe((state) => {
      const reason = state.signals[requestNo];
      if (!reason || orderPendingRef.current || endedRef.current) return;
      useQuickMatchEndSignals.getState().consume(requestNo);
      void endMatching(reason);
    });
  }, [endMatching, requestNo]);

  const cancelMatching = useCallback(async (): Promise<boolean> => {
    const no = requestNo;
    if (!no || !token || submitting) return false;
    setSubmitting(true);
    try {
      await cancelQuickMatch(no, token);
      await endMatching("cancelled", "已取消派单");
      return true;
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "取消派单失败，请稍后重试",
      );
      void pollGrabList();
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [endMatching, pollGrabList, requestNo, submitting, token]);

  const closeAuditionRoom = useCallback(async () => {
    if (!token || !userId) return;
    try {
      await closeAuditionRoomIfNeeded(
        requestNo,
        token,
        String(userId),
        Boolean(detailRef.current?.needVoice),
      );
    } catch (error) {
      console.warn("[match] close audition room failed", error);
    }
  }, [requestNo, token, userId]);

  // 选人：活动模式单选（maxSelectableCount，点其他直接切换），普通模式维持 3 人多选
  const toggleGrab = useCallback((grabId: string) => {
    if (selectionLockedRef.current) return;
    const maxSelectable = resolveMaxSelectableCount(detailRef.current);
    const result = applyGrabSelection(
      selectedGrabIdsRef.current,
      grabId,
      maxSelectable,
    );
    selectedGrabIdsRef.current = result.ids;
    setSelectedGrabIds(result.ids);
    if (result.overLimit) {
      showToast(`最多选择${maxSelectable}名陪练`);
    }
  }, []);

  const updateDetail = useCallback((nextDetail: QuickMatchRequestDetail) => {
    if (
      nextDetail.requestNo !== requestNoRef.current ||
      endedRef.current ||
      orderPendingRef.current
    ) {
      return;
    }
    detailRevisionRef.current += 1;
    detailRef.current = nextDetail;
    setDetail(nextDetail);
  }, []);

  return {
    requestNo,
    detail,
    detailRef,
    updateDetail,
    candidates,
    newCandidateIds,
    selectedGrabIds,
    countdownSec,
    countdownText: formatCountdown(countdownSec),
    submitting,
    orderPending,
    setSubmitting,
    setOrderPending,
    setSelectionLocked,
    cancelMatching,
    closeAuditionRoom,
    toggleGrab,
  };
}
