import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { createMemberSnapshotEvents } from "./member-snapshot-events";
import { reconcileMembers } from "./member-normalize";
import type { VoiceRoomMember } from "./voice-room.types";
import { voiceRoomApi } from "./voice-room.api";
import { subscribeVoiceChatConnection, subscribeVoiceChatMembers } from "./voice-room-rongcloud";

/** 融云重连与回前台可能连续触发，与 join 时的 detail 拉取共用最小间隔 */
const RECONCILE_MIN_INTERVAL_MS = 5_000;
// 对齐 PC 端 useRtcRecovery 的 30s watchdog：漏掉的成员事件没有别的推送来源，
// 周期对账是最终的兜底手段
const RECONCILE_WATCHDOG_INTERVAL_MS = 30_000;

type ReconcileCurrentUser = {
  id: string;
  nickname?: string;
  headImage?: string;
};

type ReconcileRoomRef = {
  current: {
    roomVersion?: string | number;
    rongChatroomId?: string;
    creatorUserId?: string | number;
    serviceUserId?: string | number;
  } | null;
};

type VoiceRoomMembersReconcileOptions = {
  roomId?: string;
  accessToken?: string | null;
  currentUser?: ReconcileCurrentUser | null;
  roomRef: ReconcileRoomRef;
  kickedRef: { current: boolean };
  hydrateMemberProfiles: (userIds: string[], token: string) => void;
  setMembers: (updater: (items: VoiceRoomMember[]) => VoiceRoomMember[]) => void;
};

/**
 * 融云聊天室成员变更事件不存离线：断网/重连期间漏掉的退出事件会让成员永久残留。
 * 回前台、融云重连与 30s watchdog 时重拉成员快照，用后端权威名单校准本地列表。
 * 数据源为专用 members 端点（detail 从不返回成员）；任何失败都跳过本次对账，不清空列表。
 */
export function useVoiceRoomMembersReconcile({
  roomId,
  accessToken,
  currentUser,
  roomRef,
  kickedRef,
  hydrateMemberProfiles,
  setMembers,
}: VoiceRoomMembersReconcileOptions) {
  useEffect(() => {
    if (!roomId || !accessToken) {
      return;
    }
    let active = true;
    let inFlight = false;
    let lastAttemptAt = Date.now();
    let eventRoomKey = "";
    let events = createMemberSnapshotEvents();
    function memberEvents() {
      const key = JSON.stringify([roomRef.current?.rongChatroomId, roomRef.current?.roomVersion]);
      if (key !== eventRoomKey) {
        eventRoomKey = key;
        events = createMemberSnapshotEvents();
      }
      return events;
    }
    const unsubscribeMembers = subscribeVoiceChatMembers((targetId, actions) => {
      if (targetId === roomRef.current?.rongChatroomId) {
        memberEvents().record(actions);
      }
    });
    async function reconcile() {
      const now = Date.now();
      const roomVersion = roomRef.current?.roomVersion;
      if (!active || kickedRef.current || inFlight || roomVersion == null
        || now - lastAttemptAt < RECONCILE_MIN_INTERVAL_MS) {
        return;
      }
      lastAttemptAt = now;
      inFlight = true;
      try {
        const snapshot = await voiceRoomApi.getRoomMembers(roomId!, roomVersion, accessToken!);
        // 切房、切账号、卸载或房间重建后，旧请求不再修改新会话。
        if (!active || kickedRef.current || String(roomRef.current?.roomVersion ?? "") !== String(roomVersion)) {
          return;
        }
        const room = roomRef.current;
        const memberIds = memberEvents().apply(snapshot.members.map((member) => String(member.userId)), now);
        setMembers((items) => {
          const byId = new Map([...items, ...snapshot.members].map((member) => [String(member.userId), member]));
          return reconcileMembers(items, {
            roomVersion: snapshot.roomVersion,
            creatorUserId: room?.creatorUserId,
            serviceUserId: room?.serviceUserId,
            members: memberIds.map((userId) => byId.get(userId) ?? { userId, nickname: `用户${userId}` }),
          }, currentUser ?? undefined);
        });
        hydrateMemberProfiles(memberIds.filter((id) => id && id !== currentUser?.id), accessToken!);
      } catch (cause) {
        console.warn("[voice-room] member reconcile failed", cause);
      } finally {
        inFlight = false;
      }
    }
    const appState = AppState.addEventListener("change", (state: AppStateStatus) => {
      if (state === "active") {
        reconcile();
      }
    });
    const unsubscribeConnection = subscribeVoiceChatConnection((connected) => {
      if (connected) {
        reconcile();
      }
    });
    const timer = setInterval(reconcile, RECONCILE_WATCHDOG_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
      appState.remove();
      unsubscribeConnection();
      unsubscribeMembers();
    };
  }, [roomId, accessToken, currentUser, roomRef, kickedRef, hydrateMemberProfiles, setMembers]);
}
