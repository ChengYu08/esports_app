import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthStore } from "@esports/auth";
import { subscribeRongCommands } from "@/features/message/rongcloud-im";
import { showToast } from "@/shared/ui/app-toast";

import { channelRoomApi, type ChannelMove, type ChannelRoom } from "../api/channel.api";

type UseChannelMoveInviteArgs = {
  /** 当前所在房间：null（已退出/切房中）时邀请一律失效收起（对齐 PC 端 activeRoom 校验） */
  room: ChannelRoom | null;
  /** 切房执行器：预检+离原房+带 moveToken 进入目标房（大厅 switchRoom），返回是否成功发起 */
  switchRoom: (target: ChannelRoom, password?: string, moveToken?: string) => Promise<boolean>;
};

/** 解析命令消息 data.move（字段驼峰，对齐 PC 端 ChannelMove；expiresAt 兼容字符串时间戳） */
function parseMove(data: Record<string, unknown>): ChannelMove | null {
  const raw = data.move;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const move = raw as Record<string, unknown>;
  if (typeof move.token !== "string" || !move.token) {
    return null;
  }
  const expiresAt = Number(move.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    return null;
  }
  return {
    userId: String(move.userId ?? ""),
    operatorUserId: String(move.operatorUserId ?? ""),
    fromRoomId: String(move.fromRoomId ?? ""),
    fromRoomVersion: String(move.fromRoomVersion ?? ""),
    roomId: String(move.roomId ?? ""),
    roomVersion: String(move.roomVersion ?? ""),
    token: move.token,
    expiresAt,
    invitation: move.invitation === true,
    targetRoomName: typeof move.targetRoomName === "string" ? move.targetRoomName : undefined,
  };
}

/**
 * 被移动成员的移动邀请流程（对齐 PC 端 useChannelRoomMoves）：
 * 订阅命令消息 CHANNEL_ROOM_MOVE_INVITATION，本人且仍在原房才排队弹确认；
 * 同意 → claimMove → switchRoom(moveToken) → completeMove(成功/失败)；
 * 拒绝只关闭弹窗，服务端到期自动作废邀请。切房/退出/换号时弹窗与队列整体失效。
 */
export function useChannelMoveInvite({ room, switchRoom }: UseChannelMoveInviteArgs) {
  const token = useAuthStore((state) => state.accessToken);
  const selfId = useAuthStore((state) => state.user?.id);
  const [current, setCurrent] = useState<ChannelMove | null>(null);
  const [busy, setBusy] = useState(false);
  // 待展示邀请队列与已见令牌去重表（只在授权有效期内保留，对齐 PC 端 completed/seenInvitations）
  const queueRef = useRef<ChannelMove[]>([]);
  const seenRef = useRef(new Map<string, number>());
  const roomRef = useRef(room);
  roomRef.current = room;
  const currentRef = useRef(current);
  currentRef.current = current;
  // 同意执行期间冻结失效收起：切房由本流程发起，弹窗不因自己的 room 变化被误收
  const executingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const switchRoomRef = useRef(switchRoom);
  switchRoomRef.current = switchRoom;
  // 已发起切房、等待进入目标房后回报的移动（对齐 PC 端「实际进入才回报成功」）
  const pendingReportRef = useRef<{ move: ChannelMove; deadline: number; ownerToken: string; ownerId: string } | null>(null);
  const executeMoveRef = useRef<(move: ChannelMove) => Promise<void>>(async () => {});
  const directMovesRef = useRef<ChannelMove[]>([]);
  const pumpDirectRef = useRef<() => void>(() => {});

  // 邀请有效性：本人 + 仍在发起时的原房（id/version 一致）+ 未过期（对齐 PC 端 valid）
  const isValid = useCallback(
    (move: ChannelMove) => {
      const active = roomRef.current;
      return Boolean(
        token && selfId && useAuthStore.getState().accessToken === token
          && String(useAuthStore.getState().user?.id) === String(selfId)
          && String(move.userId) === String(selfId)
          && active
          && String(active.id) === move.fromRoomId
          && String(active.roomVersion) === move.fromRoomVersion
          && move.expiresAt > Date.now(),
      );
    },
    [token, selfId],
  );

  // 展示队列中下一条有效邀请（无效项直接丢弃），并挂过期自动关闭定时器
  const showNext = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    for (const [key, expiresAt] of seenRef.current) {
      if (expiresAt <= Date.now()) {
        seenRef.current.delete(key);
      }
    }
    let next: ChannelMove | null = null;
    while (queueRef.current.length > 0) {
      const candidate = queueRef.current.shift() as ChannelMove;
      if (isValid(candidate)) {
        next = candidate;
        break;
      }
    }
    setCurrent(next);
    if (next) {
      timerRef.current = setTimeout(() => {
        showNextRef.current();
      }, Math.max(0, next.expiresAt - Date.now()));
    }
  }, [isValid]);
  const showNextRef = useRef(showNext);
  showNextRef.current = showNext;

  useEffect(() => {
    if (!token || !selfId) {
      return;
    }
    const unsubscribe = subscribeRongCommands((command) => {
      if (command.name !== "CHANNEL_ROOM_MOVE_INVITATION" && command.name !== "CHANNEL_ROOM_MOVE") {
        return;
      }
      const move = parseMove(command.data);
      if (!move || move.invitation !== (command.name === "CHANNEL_ROOM_MOVE_INVITATION") || seenRef.current.has(move.token)) {
        return;
      }
      if (String(move.userId) !== String(selfId)) {
        return;
      }
      const active = roomRef.current;
      if (!active || String(active.id) !== move.fromRoomId || String(active.roomVersion) !== move.fromRoomVersion) {
        return;
      }
      if (move.expiresAt <= Date.now()) {
        return;
      }
      seenRef.current.set(move.token, move.expiresAt);
      if (!move.invitation) {
        directMovesRef.current.push(move);
        pumpDirectRef.current();
        return;
      }
      queueRef.current.push(move);
      showNextRef.current();
    });
    return () => {
      unsubscribe();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [token, selfId]);

  // 房间切换/退出、账号变化：当前弹窗失效即收起并尝试下一条（对齐 PC 端 stopInvitationWatch）
  useEffect(() => {
    if (executingRef.current) {
      return;
    }
    const currentMove = currentRef.current;
    if (currentMove && !isValid(currentMove)) {
      showNextRef.current();
    }
  }, [room?.id, room?.roomVersion, token, selfId, isValid]);

  // 切房发起后的回报看护：room 到达目标房（enter 完成 join API）回报成功；超时未到达回报失败。
  // 对齐 PC 端「正式准入成功且实际激活后才回报」，interval 常驻 1s，pending 为空时零开销返回
  useEffect(() => {
    if (!token) {
      return;
    }
    const timer = setInterval(() => {
      const pending = pendingReportRef.current;
      if (!pending || executingRef.current) {
        return;
      }
      if (useAuthStore.getState().accessToken !== pending.ownerToken || String(useAuthStore.getState().user?.id) !== pending.ownerId) {
        pendingReportRef.current = null;
        directMovesRef.current = [];
        return;
      }
      const { move, deadline } = pending;
      const active = roomRef.current;
      const reached = Boolean(active && String(active.id) === move.roomId && String(active.roomVersion) === move.roomVersion);
      if (!reached && Date.now() <= deadline) {
        return;
      }
      pendingReportRef.current = null;
      channelRoomApi.completeMove(token, move.token, reached).catch(() => {
        showToast("移动结果回报失败，请房间管理员刷新成员确认");
      });
      pumpDirectRef.current();
    }, 1000);
    return () => clearInterval(timer);
  }, [token]);

  // 页面卸载时仍有已领取但尚未到达目标房的移动：回报失败，避免管理员一直等到凭证过期。
  // 已到达或已超时的移动在上面的看护里回报过，这里不会重复。
  useEffect(() => () => {
    const pending = pendingReportRef.current;
    if (!pending || useAuthStore.getState().accessToken !== pending.ownerToken) {
      return;
    }
    pendingReportRef.current = null;
    void channelRoomApi.completeMove(pending.ownerToken, pending.move.token, false).catch(() => {});
  }, []);

  // 同意：领取令牌 → 带 moveToken 发起切房；实际进入目标房后由回报看护上报成功（claim 后必须回报，对齐 PC 端 finally completeMove）
  const executeMove = useCallback(async (move: ChannelMove) => {
    if (executingRef.current || pendingReportRef.current || !token || !isValid(move)) {
      return;
    }
    setBusy(true);
    executingRef.current = true;
    // 点击同意即放弃其余排队邀请（对齐 PC 端 invitationQueue.clear）
    queueRef.current = [];
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    let claimed = false;
    try {
      await channelRoomApi.claimMove(token, move.token);
      claimed = true;
      if (!isValid(move)) {
        throw new Error("当前房间已变化，移动已取消");
      }
      const started = await switchRoomRef.current({ id: move.roomId, roomVersion: move.roomVersion }, undefined, move.token);
      if (!started) {
        throw new Error("移动失败，请稍后重试");
      }
      if (useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(selfId)) {
        return;
      }
      // 切房已发起：交给回报看护等待 enter 完成后上报（预检通过但进房失败时按超时回报失败）
      pendingReportRef.current = { move, deadline: Date.now() + 30_000, ownerToken: token, ownerId: String(selfId) };
    } catch (cause) {
      const sameAccount = useAuthStore.getState().accessToken === token && String(useAuthStore.getState().user?.id) === String(selfId);
      if (sameAccount) {
        showToast(cause instanceof Error ? cause.message : "移动失败，请自行重新进入房间");
      }
      if (claimed && sameAccount) {
        await channelRoomApi.completeMove(token, move.token, false).catch(() => {
          showToast("移动结果回报失败，请房间管理员刷新成员确认");
        });
      }
    } finally {
      executingRef.current = false;
      setBusy(false);
      setCurrent(null);
      showNextRef.current();
      pumpDirectRef.current();
    }
  }, [token, selfId, isValid]);
  // 命令订阅与回报看护通过 ref 取最新实现：提交阶段写入，不在渲染期读写 ref
  useEffect(() => {
    executeMoveRef.current = executeMove;
    pumpDirectRef.current = () => {
      if (executingRef.current || pendingReportRef.current) {
        return;
      }
      while (directMovesRef.current.length > 0) {
        const move = directMovesRef.current.shift() as ChannelMove;
        if (isValid(move)) {
          executeMoveRef.current(move);
          return;
        }
      }
    };
  });

  const accept = useCallback(async () => {
    const move = currentRef.current;
    if (move && !busy) {
      await executeMove(move);
    }
  }, [busy, executeMove]);

  // 拒绝只关闭当前弹窗，不回传服务端：邀请到期自动作废（对齐 PC 端 onClose）
  const reject = useCallback(() => {
    if (busy || executingRef.current) {
      return;
    }
    setCurrent(null);
    showNextRef.current();
  }, [busy]);

  return { invite: current, busy, accept, reject };
}
