import { useAuthStore } from "@esports/auth";
import { randomUUID } from "expo-crypto";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import { AppState } from "react-native";

import { logger } from "@/core/logging/logger";
import { ApiError } from "@/core/network/api-client";
import { useUserProfileStore } from "@/features/auth/user-profile-store";
import { uploadChatImage } from "@/features/message/chat-image-upload";
import { initializeRongCloud, subscribeRongChatRoomEntries, subscribeRongCommands, subscribeRongMessageEvents } from "@/features/message/rongcloud-im";
import { resolveVoiceRoomId, voiceRoomApi } from "@/features/voice-room/voice-room.api";
import { checkVoiceDeviceRelease, checkVoiceOccupancy, confirmVoiceDevice, ensureVoiceDevice } from "@/features/voice-room/voice-room-device";
import { exitOccupiedVoiceRoom } from "@/features/voice-room/exit-voice-room";
import { getCachedVoiceChatMessages, setCachedVoiceChatMessages, subscribeCachedVoiceChatAppends } from "@/features/voice-room/voice-room-message-cache";
import { createMemberSnapshotEvents } from "@/features/voice-room/member-snapshot-events";
import { joinVoiceChatRoom, leaveVoiceChatRoom, sendVoiceChatImage, sendVoiceChatMessage, subscribeVoiceChatMessages, subscribeVoiceChatMembers } from "@/features/voice-room/voice-room-rongcloud";
import { applyVoiceRtcRole, getVoiceRtcSnapshot, isVoiceRtcPublishing, joinVoiceRtc, leaveVoiceRtc, muteVoiceRtc, type VoiceRtcCallbacks, type VoiceRtcPublishRole } from "@/features/voice-room/voice-room-rtc";
import { useVoiceRoomSessionStore, type ActiveVoiceRoom } from "@/features/voice-room/voice-room-session";
import { classifyRtcAccess, rtcAccessTerminalMessage } from "@/features/voice-room/voice-rtc-access";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";
import type { AvatarFrame } from "@/types/avatar";
import type { UserBadge } from "@/types/user-badge";
import { mergeOrderInvites } from "@/shared/messages/merge-order-invites";
import { dedupeQuickMatchRoomShares } from "@/features/message/quick-match-room-share-message";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";

import { channelRoomApi, fetchClubChannelDirectory, getChannelRoomCandidates, type ChannelMicState, type ChannelOrderInvite, type ChannelRoom, type ChannelRoomPermissions } from "./api/channel.api";
import { useChannelWindow } from "./channel-window";
import { buildChannelEventNotice } from "./channel-event-notice";
import { CHANNEL_JOIN_SOUND_REPEAT_GAP_MS, CHANNEL_MEMBER_ACTION_JOIN, CHANNEL_MEMBER_ACTION_LEAVE, playChannelJoinSound } from "./channel-join-sound";
import { buildChannelMemberChangeNotice } from "./channel-member-notice";
import { fetchChannelMemberRoles } from "./channel-member-roles";
import { createChannelMediaScheduler, type ChannelMediaIntent } from "./channel-media-scheduler";
import { beginChannelMediaExit, bindChannelMediaScheduler, isChannelMediaExiting, requestChannelMediaSync, resetChannelMediaExit, resumeChannelMedia, stopChannelMediaScheduler } from "./channel-media-exit";
import { acceptChannelMicState } from "./channel-seat-state";
import { canViewRoomOrder } from "./room-order-visibility";
import { leaveActiveRoomForChannelInvite } from "./channel-invite-entry";
import { mergeChannelMemberBubbles, mergeChannelMemberFrames } from "./channel-member-avatar";
import { createChannelEntryEffects, type ChannelEntryEffect, type ChannelMount } from "./channel-entry-effects";
import { clearChannelReceptionEntry, isChannelReceptionEntry } from "./channel-reception-entry";

type Member = { userId: string; nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null; chatBubble?: AvatarFrame | null; badges?: UserBadge[] | null; roleName?: string; roleCode?: string; roleWeight: number };

/** SDK 自动重连的观察窗口：期间不打断 SDK 自愈，超时后才主动重入（对齐 PC 端） */
const RTC_RECONNECT_GRACE_MS = 60_000;
/** 后台巡检间隔：只读本地快照，连接健康时不产生网络请求 */
const RTC_WATCHDOG_INTERVAL_MS = 30_000;
/** 开麦后等待 SDK 上报发布状态的兜底时间，超时按未生效反馈 */
const MIC_PUBLISH_TIMEOUT_MS = 10_000;
/** 发布请求已被 SDK 接受后，再额外等待上报状态的时间；到时仍未上报则按已开麦处理 */
const MIC_PUBLISH_REPORT_WAIT_MS = 2_000;
/** 刚发起发布后的观察窗口：期间不因 SDK 尚未上报发布成功而重复请求准入 */
const PUBLISH_SETTLE_GRACE_MS = 5_000;
/** SDK StreamPublishState.PubStatePublished */
const PUBLISH_STATE_PUBLISHED = 3;
/** 合并声网本地与远端分批回调，并在停止说话后清除声纹。 */
const SPEAKING_HOLD_MS = 600;

/**
 * 麦克风开关的结果：
 * - applied：已生效（开麦以 SDK 确认发布成功为准）
 * - preferred：未上麦，仅记录偏好，上麦后自动对齐
 * - closed-unsynced：本地已闭麦，但服务端席位状态同步失败
 * - failed：未生效
 */
export type ChannelMicSwitchResult = "applied" | "preferred" | "closed-unsynced" | "failed";

/** 本人在麦位快照中的席位状态，null 表示不在麦 */
type MediaSeat = { micId?: string; muted?: boolean } | null;

/** 融云消息 user 字段携带的发送人信息，接收端靠它展示昵称头像 */
function chatSender(user: { id?: string | number; nickname?: string; headImage?: string } | null | undefined) {
  if (!user?.id) {
    return undefined;
  }
  return { userId: String(user.id), nickname: user.nickname, headImage: user.headImage };
}

export function useChannelLobby(clubId?: string, channelId?: string, initialRoomId?: string) {
  const queryClient = useQueryClient();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const [room, setRoom] = useState<ChannelRoom | null>(null);
  const [mic, setMic] = useState<ChannelMicState | null>(null);
  const [members, setMembersState] = useState<Member[]>([]);
  // 成员表镜像：消息到达的事件回调是长驻闭包，读 state 只能拿到旧值；
  // 代发的公屏消息不带资料，需要在到达的这一刻读「此刻」的成员表把昵称/头像/角色定格到消息上
  const membersRef = useRef<Member[]>([]);
  const setMembers = useCallback((update: SetStateAction<Member[]>) => {
    setMembersState((prev) => {
      const next = typeof update === "function" ? update(prev) : update;
      membersRef.current = next;
      return next;
    });
  }, []);
  const [messages, setMessagesState] = useState<VoiceRoomMessage[]>([]);
  // 消息状态镜像进会话级缓存：发送回执按 localId 查缓存替换本地回显，
  // 不同步的话自己发的消息会一直停留在客户端临时 id 上（对齐语聊房 useVoiceRoomMessages）
  const messagesRoomRef = useRef<string | undefined>(undefined);
  const setMessages = useCallback((update: SetStateAction<VoiceRoomMessage[]>) => {
    setMessagesState((prev) => {
      const next = dedupeQuickMatchRoomShares(typeof update === "function" ? update(prev) : update);
      const target = messagesRoomRef.current;
      if (target) {
        setCachedVoiceChatMessages(target, next);
      }
      return next;
    });
  }, []);
  const [orders, setOrders] = useState<ChannelOrderInvite[]>([]);
  const orderScopeRef = useRef("");
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [speaking, setSpeaking] = useState<string[]>([]);
  const speakingLastAt = useRef(new Map<string, number>());
  const speakingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearSpeaking = useCallback(() => {
    if (speakingTimer.current) {
      clearTimeout(speakingTimer.current);
      speakingTimer.current = null;
    }
    speakingLastAt.current.clear();
    setSpeaking([]);
  }, []);
  useEffect(() => () => {
    if (speakingTimer.current) {
      clearTimeout(speakingTimer.current);
    }
    speakingLastAt.current.clear();
  }, []);
  const [orderError, setOrderError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [voiceConnection, setVoiceConnection] = useState<"connected" | "connecting" | "failed">("connecting");
  const [revision, setRevision] = useState(0);
  const [password, setPassword] = useState<string | undefined>();
  // 进房目标房间：私聊邀请卡带 roomId 进入时作为初始值（对齐 PC 端分享 roomId 明确进房），
  // 房间列表切房共用该状态：非空时进入流程只尝试该房间，不找替补
  const [targetRoomId, setTargetRoomId] = useState<string | undefined>(initialRoomId ? String(initialRoomId) : undefined);
  // 被密码拦下的候选房（对齐 PC 端 pendingRoom）：默认落房逐个尝试时密码房命中即停、不再跳过它找后面的公开房，
  // 进房输密弹窗以它为预检/重进目标——从俱乐部首页进大厅不带 roomId，路由参数兜底不到，必须由进入流程记录
  const [passwordBlockedRoom, setPasswordBlockedRoom] = useState<ChannelRoom | null>(null);
  // 被移动成员准入凭证：同意移动邀请后进入目标房时随预检/进房下发（对齐 PC 端 moveToken）
  const [moveToken, setMoveToken] = useState<string | undefined>();
  // 本人房内操作权限：来自 /rooms/permissions 实时查岗位表，进房/切房/房间事件刷新时重取，
  // 后台中途提权后下一次刷新即生效（KV 岗位标签仅做展示，不承担权限判定）
  const [permissions, setPermissions] = useState<ChannelRoomPermissions | null>(null);
  // 权限镜像：入房提示音等长驻事件闭包读 state 只能拿到旧值，落地时同步写入
  const permissionsRef = useRef<ChannelRoomPermissions | null>(null);
  const [permissionsReady, setPermissionsReady] = useState(false);
  // 麦克风开麦偏好（对齐 PC 端 micOpenPreference）：未上麦时只记录偏好，上麦后自动对齐服务端席位闭麦状态
  const [micOpenPreference, setMicOpenPreference] = useState(false);
  // 已做过「席位闭麦状态 ↔ 开麦偏好」自动对齐的席位 micId：每个席位会话只同步一次，避免与人工开关互搏
  const alignedMicIdRef = useRef<string | null>(null);
  const previousSeatMutedRef = useRef<boolean | null>(null);
  const activeRef = useRef(true);
  const operationRef = useRef(false);
  // ---- 语音连接协调状态：SDK 回调与恢复任务会在异步等待点之后读取，统一放 ref；
  // 退出意图与调度器登记在 channel-media-exit（会话级），悬浮窗、邀请卡等入口共用 ----
  /** 本人当前席位，提交阶段写入最新值 */
  const selfSeatRef = useRef<MediaSeat>(null);
  /** 用户主动闭麦后不自动重新打开发送，直到再次主动开麦 */
  const micClosedByUserRef = useRef(true);
  /** 最近一次成功应用到连接的「房间 + 麦位 + 意愿」标识，用于不发请求的健康判断 */
  const appliedMediaKeyRef = useRef<string | null>(null);
  /** 角色或凭证未能在原连接上生效：下一次恢复按重入频道处理 */
  const forceRejoinRef = useRef(false);
  const reconnectingSinceRef = useRef<number | null>(null);
  /** 上一帧语音连接状态：仅在状态迁移时弹 Toast，跳过首帧（首帧 connecting 是建立连接，不是重连） */
  const prevVoiceConnectionRef = useRef<"connected" | "connecting" | "failed" | null>(null);
  /** 房间窗口打开中才弹连接提示：离开/最小化/注销清理（窗口关闭）后连接回调不再打扰 */
  const channelWindowOpen = useChannelWindow((state) => state.mode === "open");
  useEffect(() => {
    const previous = prevVoiceConnectionRef.current;
    prevVoiceConnectionRef.current = voiceConnection;
    if (channelWindowOpen === false || previous == null || voiceConnection === previous || voiceConnection === "connected") {
      return;
    }
    showToast(voiceConnection === "failed" ? "语音连接已断开，请检查网络" : "语音正在重连…");
  }, [voiceConnection, channelWindowOpen]);
  /** 等待 SDK 确认发布成功的开麦请求 */
  const micPublishWaiterRef = useRef<((published: boolean) => void) | null>(null);
  /** 最近一次恢复流程成功发起本地音频发布的时间与累计序号（序号只增不减，用于判定某次操作期间是否发起过发布） */
  const publishRequestedRef = useRef({ at: 0, seq: 0 });
  /** 本地已闭麦但服务端席位尚未确认闭麦：界面保持闭麦显示 */
  const [micSuppressed, setMicSuppressed] = useState(false);
  // 麦位状态手动刷新入口：弹窗（连麦管理/排队列表）打开时补拉一次最新快照（对齐 PC 端打开即 refresh）；
  // 返回本次补拉是否成功，弹窗据此展示失败重试态
  const refreshMicRef = useRef<(() => Promise<boolean>) | null>(null);
  // 房间状态全量手动刷新入口：在房人员弹窗打开时补拉（成员/人数/麦位同批落地，避免标题与列表错位）；
  // 实际逻辑由房间 effect 注入，引用稳定供弹窗 effect 依赖
  const refreshRoomRef = useRef<(() => Promise<boolean>) | null>(null);
  const memberRolesRef = useRef<{ chatroomId: string; roles: Awaited<ReturnType<typeof fetchChannelMemberRoles>> } | null>(null);
  const [mounts, setMounts] = useState<ChannelMount[]>([]);
  const finishMount = useCallback((id: string) => setMounts((items) => items.filter((item) => item.id !== id)), []);
  const [entryEffect, setEntryEffect] = useState<ChannelEntryEffect | null>(null);
  const entryEffectsRef = useRef<ReturnType<typeof createChannelEntryEffects> | null>(null);
  const newEntryRoomRef = useRef<string | null>(null);
  const entryEffectLoaded = useCallback((id: number) => entryEffectsRef.current?.loaded(id), []);
  const entryEffectFinished = useCallback((id: number) => entryEffectsRef.current?.finished(id), []);
  const entryEffectFailed = useCallback((id: number) => entryEffectsRef.current?.failed(id), []);

  /** 结束等待中的开麦确认；没有等待中的请求时不做任何事 */
  const settleMicPublish = useCallback((published: boolean) => {
    const waiter = micPublishWaiterRef.current;
    micPublishWaiterRef.current = null;
    if (waiter) {
      waiter(published);
    }
  }, []);

  // 声网回调只做两件事：上报连接事实、唤醒恢复调度；重连、续期、切角色的顺序统一由调度流程决定。
  // 对象只创建一次（只引用稳定的 setter 与 ref），进房与重入都复用同一份。
  const [rtcCallbacks] = useState<VoiceRtcCallbacks>(() => ({
    // 凭证将过期：静默续期，不打断现有连接
    onTokenWillExpire: () => {
      requestChannelMediaSync({ renew: true });
    },
    // 凭证已失效：重新准入后续期，连接已断则重入
    onTokenExpired: () => {
      requestChannelMediaSync({ renew: true });
    },
    onConnectionStateChanged: (state) => {
      if (isChannelMediaExiting()) {
        return;
      }
      setVoiceConnection((previous) => (previous === state ? previous : state));
      requestChannelMediaSync(state === "connected" ? { inspect: true } : {});
    },
    onConnectionRejected: (reason) => {
      // 同账号在其它设备进入语音：核对归属，已交出归属的设备只做本地清理。
      // 被服务端封禁（踢出、拉黑）由准入状态判定为终止，不按设备切换处理
      if (reason === "same-uid") {
        const accessToken = useAuthStore.getState().accessToken;
        if (accessToken) {
          checkVoiceDeviceRelease(accessToken, true).catch((cause) => {
            logger.warn("channel.device_release_failed", { error: String(cause) });
          });
        }
      }
      requestChannelMediaSync();
    },
    onAudioPublishStateChanged: (state) => {
      if (state === PUBLISH_STATE_PUBLISHED) {
        settleMicPublish(true);
        return;
      }
      // 发布状态回落：若当前本应发布，由后台复核重新应用（不需要发布时复核会直接返回）
      void requestChannelMediaSync({}, true);
    },
    onSpeakingChanged: (ids) => {
      const now = Date.now();
      ids.forEach((id) => {
        const userId = id === "0" ? String(useAuthStore.getState().user?.id ?? "") : id;
        if (userId) {
          speakingLastAt.current.set(userId, now);
        }
      });
      function updateSpeaking() {
        const timestamp = Date.now();
        for (const [userId, lastAt] of speakingLastAt.current) {
          if (timestamp - lastAt >= SPEAKING_HOLD_MS) {
            speakingLastAt.current.delete(userId);
          }
        }
        const next = [...speakingLastAt.current.keys()].sort();
        setSpeaking((previous) => sameUidList(previous, next) ? previous : next);
        if (speakingTimer.current) {
          clearTimeout(speakingTimer.current);
          speakingTimer.current = null;
        }
        if (next.length) {
          const earliest = Math.min(...speakingLastAt.current.values());
          speakingTimer.current = setTimeout(updateSpeaking, Math.max(1, earliest + SPEAKING_HOLD_MS - timestamp));
        }
      }
      updateSpeaking();
    },
  }));

  /** 等待 SDK 上报本地音频发布成功；已在发布中则立即成功，超时返回 false */
  const waitForMicPublish = useCallback(() => new Promise<boolean>((resolve) => {
    if (isVoiceRtcPublishing()) {
      resolve(true);
      return;
    }
    // 新的开麦请求取代尚未结束的等待
    settleMicPublish(false);
    const timer = setTimeout(() => settleMicPublish(false), MIC_PUBLISH_TIMEOUT_MS);
    micPublishWaiterRef.current = (published) => {
      clearTimeout(timer);
      resolve(published);
    };
  }), [settleMicPublish]);

  useEffect(() => {
    let cancelled = false;
    activeRef.current = true;
    async function enter() {
      resetChannelMediaExit();
      setPermissions(null);
      permissionsRef.current = null;
      setPermissionsReady(false);
      if (!clubId || !channelId || !token || !user?.id) {
        setError("请登录后进入频道");
        setBusy(false);
        return;
      }
      setBusy(true);
      setError("");
      let prepared: ChannelRoom | null = null;
      let session: ActiveVoiceRoom | null = null;
      let joinedIm = false;
      let newlyJoined = false;
      let departedRemoteRoom = "";
      let initialRoom = useVoiceRoomSessionStore.getState().activeRoom;
      const valid = () => {
        const current = useVoiceRoomSessionStore.getState().activeRoom;
        const sameRoom = !current && !initialRoom || Boolean(current && initialRoom && current.roomId === initialRoom.roomId && current.roomVersion === initialRoom.roomVersion);
        return !cancelled && useAuthStore.getState().accessToken === token && String(useAuthStore.getState().user?.id) === String(user.id) && sameRoom;
      };
      try {
        const directory = await fetchClubChannelDirectory(clubId);
        if (!directory || directory.id !== channelId || !directory.enabled) {
          throw new Error("频道未开放");
        }
        // 指定切房目标时只尝试该房间，不找替补（对齐 PC 端 enter 手动进房）
        const targetNode = targetRoomId
          ? directory.nodes.find((node) => node.nodeType === "ROOM" && node.roomId === targetRoomId && node.room)
          : undefined;
        if (targetRoomId && !targetNode) {
          throw new Error("房间已下架，请选择其他房间");
        }
        const candidates = targetNode ? [targetNode.room as ChannelRoom] : getChannelRoomCandidates(directory);
        const occupancy = await checkVoiceOccupancy(token);
        if (!valid()) {
          return;
        }
        let remoteRoom = occupancy.currentSession ? null : occupancy.room;
        if (remoteRoom && initialRoom) {
          throw new Error("当前语聊房状态正在同步，请稍后重试");
        }
        if (targetRoomId && isChannelReceptionEntry(targetRoomId, clubId, String(user.id))) {
          const occupied = occupancy.room;
          const alreadyHere = occupied && String(occupied.id) === targetRoomId && occupancy.currentSession
            && initialRoom?.roomId === targetRoomId && initialRoom.roomVersion === String(occupied.roomVersion);
          if (!alreadyHere) {
            try {
              await channelRoomApi.preflight(targetRoomId, randomUUID(), token, password, moveToken);
            } catch (cause) {
              if (!password && candidates[0]?.accessType === "PASSWORD" && cause instanceof Error && cause.message.includes("密码")) {
                setPasswordBlockedRoom(candidates[0]);
              }
              throw cause;
            }
            if (!valid()) {
              return;
            }
            if (initialRoom && (!occupied || initialRoom.roomId !== String(occupied.id) || initialRoom.roomVersion !== String(occupied.roomVersion))) {
              throw new Error("当前语聊房状态已变化，请重试");
            }
            if (occupied) {
              if (occupied.roomVersion == null) {
                throw new Error("当前语聊房信息不完整，请重试");
              }
              if (initialRoom?.roomType === "CHANNEL") {
                beginChannelMediaExit();
              }
              await exitOccupiedVoiceRoom({
                roomId: String(occupied.id),
                roomVersion: occupied.roomVersion,
                creatorUserId: occupied.creatorUserId,
                rongChatroomId: occupied.rongChatroomId,
              }, String(user.id), token);
              if (cancelled || useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(user.id)) {
                return;
              }
              if (useVoiceRoomSessionStore.getState().activeRoom || useVoiceRoomSessionStore.getState().joiningRoom) {
                throw new Error("当前语聊房状态已变化，请重试");
              }
              initialRoom = null;
            }
          }
          clearChannelReceptionEntry(targetRoomId, clubId, String(user.id));
        }
        if (initialRoom && targetRoomId && initialRoom.roomId !== targetRoomId) {
          const target = candidates[0];
          try {
            await channelRoomApi.preflight(targetRoomId, randomUUID(), token, password, moveToken);
          } catch (cause) {
            if (!password && target?.accessType === "PASSWORD" && cause instanceof Error && cause.message.includes("密码")) {
              setPasswordBlockedRoom(target);
            }
            throw cause;
          }
          if (!valid()) {
            return;
          }
          if (!await leaveActiveRoomForChannelInvite(targetRoomId)) {
            throw new Error("已取消切换房间");
          }
          if (cancelled || useAuthStore.getState().accessToken !== token || String(useAuthStore.getState().user?.id) !== String(user.id)) {
            return;
          }
          if (useVoiceRoomSessionStore.getState().activeRoom) {
            throw new Error("当前语聊房状态已变化，请重试");
          }
          initialRoom = null;
        }
        const remoteRoomId = remoteRoom ? String(remoteRoom.id) : "";
        const remoteCandidate = candidates.find((item) => String(item.id) === remoteRoomId);
        const joined = remoteRoom ? (remoteCandidate ? remoteRoom : null) : await voiceRoomApi.getJoinedRoom(token);
        let joinedId = remoteCandidate ? String(remoteCandidate.id) : resolveVoiceRoomId(joined) || "";
        if (initialRoom && initialRoom.roomId !== joinedId) {
          throw new Error("当前语聊房状态正在同步，请稍后重试");
        }
        // 切房时服务端在房与目标不一致：先退掉残留的在房（switchRoom 已清理本地连接），失败不阻断进入
        if (targetRoomId && joinedId && joinedId !== targetRoomId) {
          try {
            await channelRoomApi.preflight(targetRoomId, randomUUID(), token, password, moveToken);
          } catch (cause) {
            if (!password && candidates[0]?.accessType === "PASSWORD" && cause instanceof Error && cause.message.includes("密码")) {
              setPasswordBlockedRoom(candidates[0]);
            }
            throw cause;
          }
          if (!valid()) {
            return;
          }
          await voiceRoomApi.leave(joinedId, joined?.roomVersion ?? "", token).catch(() => {});
          joinedId = "";
        }
        if (joinedId && !candidates.some((item) => String(item.id) === joinedId)) {
          throw new Error("请先退出当前语聊房再进入频道");
        }
        if (!(await initializeRongCloud(token))) {
          throw new Error("聊天服务连接失败，请重试");
        }
        if (!valid()) {
          return;
        }
        if (joinedId) {
          const selected = candidates.find((item) => String(item.id) === joinedId);
          if (selected) {
            if (remoteRoom && remoteCandidate) {
              await channelRoomApi.preflight(joinedId, randomUUID(), token, password, moveToken);
              if (!valid()) {
                return;
              }
              const switched = await ensureVoiceDevice(token, remoteRoom, { allowChannel: true, isCurrent: valid });
              if (!valid()) {
                return;
              }
              if (!switched || String(switched.id) !== joinedId || String(switched.roomVersion) !== String(remoteRoom.roomVersion)) {
                throw new Error("原语聊房已变化，请重新进入");
              }
            }
            const restored = await voiceRoomApi.prepareJoin(joinedId, joined?.roomVersion ?? selected.roomVersion, token);
            prepared = { ...selected, ...joined, ...restored, id: joinedId };
            newlyJoined = Boolean(remoteCandidate);
          }
        } else {
          for (const candidate of candidates) {
            const requestId = randomUUID();
            try {
              await channelRoomApi.preflight(String(candidate.id), requestId, token, password, moveToken);
              if (!valid()) {
                return;
              }
              if (remoteRoom) {
                const previous = remoteRoom;
                const previousName = previous.roomName || "原语聊房";
                const owner = previous.roomType === "PERSONAL" && String(previous.creatorUserId) === String(user.id);
                const confirmed = await useAppConfirm.getState().confirm({
                  title: "切换语聊房",
                  message: `你正在另一设备的「${previousName}」中语聊。` + (owner
                    ? "进入频道将关闭你创建的语聊房，房内其他成员也将退出，是否继续？"
                    : "进入频道将退出当前语聊房，是否继续？"),
                  confirmText: owner ? "关闭并进入" : "退出并进入",
                  cancelText: "取消",
                });
                if (!confirmed || !valid()) {
                  return;
                }
                await voiceRoomApi.leaveSession(String(previous.id), previous.roomVersion, token);
                departedRemoteRoom = previousName;
                remoteRoom = null;
                if (!valid()) {
                  return;
                }
              }
              prepared = await channelRoomApi.join(String(candidate.id), requestId, token, password, moveToken);
              newlyJoined = true;
              break;
            } catch (cause) {
              if (cause instanceof Error && cause.message === "房间人数已满") {
                continue;
              }
              // 密码房命中即停（对齐 PC 端 useChannelRoomEntry）：未带密码首次尝试被密码拦下时记录候选房，
              // 供输密弹窗定向预检与带密码重进；带密码重试仍失败则走外层错误展示，弹窗内自行承接
              if (!password && cause instanceof Error && candidate.accessType === "PASSWORD" && (cause.message === "请输入房间密码" || cause.message.startsWith("房间密码已锁定") || cause.message.startsWith("密码错误次数已达"))) {
                setPasswordBlockedRoom(candidate);
              }
              throw cause;
            }
          }
        }
        if (!prepared) {
          throw new Error(!candidates.length ? "频道暂无房间，请联系俱乐部" : targetRoomId ? "房间人数已满" : "频道人数已满");
        }
        if (!prepared.rongChatroomId || prepared.roomType !== "CHANNEL" || String(prepared.channelId) !== channelId) {
          throw new Error("频道房间信息不完整，请稍后重试");
        }
        if (!valid() || useVoiceRoomSessionStore.getState().joiningRoom) {
          throw new Error("入房已取消，请重试");
        }
        const roomId = String(prepared.id);
        // 旧房的退出（邀请卡切房等）可能已置位退出意图，接入新房前复位
        resetChannelMediaExit();
        session = { roomId, roomType: "CHANNEL", clubId, channelId, roomVersion: String(prepared.roomVersion), rongChatroomId: prepared.rongChatroomId, roomName: prepared.roomName || "频道大厅", creatorUserId: String(prepared.creatorUserId || ""), ownerName: "房间成员" };
        useVoiceRoomSessionStore.getState().beginRoomJoin(session);
        await joinVoiceChatRoom(token, prepared.rongChatroomId);
        joinedIm = true;
        if (!valid() || useVoiceRoomSessionStore.getState().joiningRoom !== session) {
          throw new Error("入房已取消");
        }
        const rtc = await voiceRoomApi.getRtcToken(roomId, prepared.roomVersion, token);
        if (!valid() || useVoiceRoomSessionStore.getState().joiningRoom !== session) {
          throw new Error("入房已取消");
        }
        if (rtc.accessStatus && rtc.accessStatus !== "READY") {
          // 关房、实例变更、封禁属于终止状态，直接展示原因；其余状态可重试
          throw new Error(classifyRtcAccess(rtc) === "terminal"
            ? rtcAccessTerminalMessage(rtc)
            : (rtc.accessMessage || "语音频道暂未就绪，请稍后重试"));
        }
        const rtcToken = rtc.token || rtc.rtcToken;
        const rtcChannel = rtc.channelName || rtc.rtcChannelName || prepared.rtcChannelName;
        if (!rtcToken || !rtcChannel) {
          throw new Error("语音频道参数不完整");
        }
        if (!valid() || useVoiceRoomSessionStore.getState().joiningRoom !== session) {
          throw new Error("入房已取消");
        }
        // 频道房使用直播场景，主播/观众只信服务端按麦位签发的资格（对齐 PC 端频道 live 模式）
        const rtcRole: VoiceRtcPublishRole = rtc.role === "BROADCASTER" ? "BROADCASTER" : "AUDIENCE";
        const rtcJoined = await joinVoiceRtc({
          appId: rtc.appId,
          token: rtcToken,
          channelName: rtcChannel,
          uid: Number(rtc.uid || rtc.agoraUid || user.id),
          live: true,
          role: rtcRole,
          callbacks: rtcCallbacks,
        });
        if (!rtcJoined || !valid() || !useVoiceRoomSessionStore.getState().completeRoomJoin(session)) {
          throw new Error("语音频道连接失败");
        }
        // 接入后确认设备归属（对齐 PC 端 session/confirm）；失败不阻断进房，由后续恢复补确认
        void confirmVoiceDevice(token, roomId, prepared.roomVersion).catch(() => {});
        setVoiceConnection("connected");
        // 切房进入新房间：清掉上一房间的消息/麦位/在房等，避免旧数据串房，等待新房间数据刷新
        setMessages([]);
        setMic(null);
        setMembers([]);
        setOrders([]);
        setOnlineCount(null);
        clearSpeaking();
        setPasswordBlockedRoom(null);
        newEntryRoomRef.current = newlyJoined ? `${roomId}:${String(prepared.roomVersion)}` : null;
        setRoom(prepared);
      } catch (cause) {
        if (session) {
          const store = useVoiceRoomSessionStore.getState();
          const ownsJoin = store.joiningRoom === session;
          if (ownsJoin) {
            store.cancelRoomJoin(session);
            if (!initialRoom) {
              await leaveVoiceRtc();
            }
          }
          if (joinedIm && ownsJoin && !initialRoom) {
            await leaveVoiceChatRoom(session.rongChatroomId);
          }
        }
        if (prepared && newlyJoined && useAuthStore.getState().accessToken === token && !joinedIdSafe(prepared, useVoiceRoomSessionStore.getState().activeRoom)) {
          await voiceRoomApi.leave(String(prepared.id), prepared.roomVersion, token).catch(() => {});
        }
        if (!cancelled) {
          const message = cause instanceof Error ? cause.message : "进入频道失败";
          setError(departedRemoteRoom ? `原设备已退出「${departedRemoteRoom}」，${message}` : message);
        }
      } finally {
        if (!cancelled) {
          setBusy(false);
        }
      }
    }
    enter();
    return () => { cancelled = true; activeRef.current = false; };
  }, [clubId, channelId, token, user?.id, revision, password, targetRoomId, moveToken]);

  // 换房/重进复位（对齐 PC 端 useChannelMic.reset）：开麦偏好清零、席位对齐记录清空、本地麦克风回到默认闭麦
  const roomSessionKey = room?.id != null ? String(room.id) : "";
  useEffect(() => {
    setMicOpenPreference(false);
    micClosedByUserRef.current = true;
    alignedMicIdRef.current = null;
    previousSeatMutedRef.current = null;
    if (roomSessionKey) {
      muteVoiceRtc(true);
    }
  }, [roomSessionKey]);

  const currentRoomId = room?.id != null ? String(room.id) : undefined;
  const currentRoomVersion = room?.roomVersion != null ? String(room.roomVersion) : undefined;
  const configRequestRef = useRef(0);
  const refreshRoomConfig = useCallback(async () => {
    if (!clubId || !currentRoomId || !currentRoomVersion || !token) {
      return;
    }
    const request = ++configRequestRef.current;
    try {
      const directory = await fetchClubChannelDirectory(clubId);
      if (!directory || request !== configRequestRef.current || useAuthStore.getState().accessToken !== token) {
        return;
      }
      const updated = getChannelRoomCandidates(directory).find((item) => String(item.id) === currentRoomId && String(item.roomVersion) === currentRoomVersion);
      if (!updated) {
        return;
      }
      setRoom((current) => {
        if (!current || String(current.id) !== currentRoomId || String(current.roomVersion) !== currentRoomVersion) {
          return current;
        }
        if (current.roomName === updated.roomName && current.notice === updated.notice && current.accessType === updated.accessType && current.backgroundUrl === updated.backgroundUrl && current.mobileBackgroundUrl === updated.mobileBackgroundUrl && current.micMode === updated.micMode && current.micCount === updated.micCount) {
          return current;
        }
        return { ...current, roomName: updated.roomName, notice: updated.notice, accessType: updated.accessType, backgroundUrl: updated.backgroundUrl, mobileBackgroundUrl: updated.mobileBackgroundUrl, micMode: updated.micMode, micCount: updated.micCount };
      });
    } catch {
      // 下次房间事件或定时刷新时重试。
    }
  }, [clubId, currentRoomId, currentRoomVersion, token]);
  useEffect(() => {
    refreshRoomConfig();
  }, [refreshRoomConfig]);
  useEffect(() => {
    const timer = setInterval(refreshRoomConfig, 15000);
    return () => { clearInterval(timer); configRequestRef.current += 1; };
  }, [refreshRoomConfig]);

  useEffect(() => {
    if (!currentRoomId || !currentRoomVersion || !token || !room?.rongChatroomId) {
      return;
    }
    let active = true;
    const roomId = currentRoomId;
    const chatroomId = room.rongChatroomId;
    messagesRoomRef.current = chatroomId;
    // 入房提示音基线（对齐 PC 端 seedChannelJoinSoundBaseline）：首刷把当前在房成员全量记入，
    // 自己进房后的既有成员补推 JOIN 不误响；收到其 LEAVE 时移出基线，退出再进可重新提醒。
    // 切房/重进时 effect 重建自动清零
    const joinSoundBaseline = new Set<string>();
    // 首刷完成前不响：进房瞬间基线未建立，无法区分既有成员与真实新进入
    let joinSoundBaselineSeeded = false;
    // 每成员上次响提示音的时间：同一条 JOIN 被融云补推多条时窗口内只响一声，
    // 不依赖 LEAVE 解锁——LEAVE 丢失/迟到也不会把后续真实进入全部拦掉
    const joinSoundPlayedAt = new Map<string, number>();
    // 进房不拉云端历史（对齐 PC 端 CHANNEL 房跳过 fetchRoomMessages）；会话内重进
    // 同房从模块缓存整体恢复，首进/切到新缓存为空时只展示进房后的实时消息
    const stopCachedAppends = subscribeCachedVoiceChatAppends(chatroomId, (message) => {
      setMessages((items) => {
        // 同一订单被新消息顶替时继承旧消息的资料快照，避免资料完整的消息被空资料消息覆盖
        const previous = message.orderInviteId
          ? items.find((item) => item.orderInviteId && item.orderInviteId === message.orderInviteId)
          : undefined;
        const merged = previous
          ? { ...message, nickname: message.nickname || previous.nickname, avatar: message.avatar || previous.avatar, avatarFrame: message.avatarFrame !== undefined ? message.avatarFrame : previous.avatarFrame, roleName: message.roleName || previous.roleName, roleCode: message.roleCode || previous.roleCode }
          : message;
        return [...items.filter(item => item.id !== merged.id
          && !(message.quickMatchShare?.eventId && item.quickMatchShare?.eventId === message.quickMatchShare.eventId)
          && !(message.orderInviteId && item.orderInviteId === message.orderInviteId)), merged];
      });
    });
    // 清除旧版本按订单列表补出的历史卡片，只保留房间实际收到的消息。
    const cachedMessages = getCachedVoiceChatMessages(chatroomId).filter((message) =>
      !message.id.startsWith("room-order-participant:") && !message.id.startsWith("room-order-companion:"));
    setMessages(mergeOrderInvites(cachedMessages, (message) => message.orderInviteId));
    const roomVersion = currentRoomVersion;
    const accessToken = token;
    const effects = createChannelEntryEffects(() => channelRoomApi.members(roomId, accessToken), setEntryEffect, (updates) => {
      setMounts((previous) => {
        const replacements = new Map(updates.map((item) => [item.id, item]));
        const updated = previous.flatMap((item) => {
          const replacement = replacements.get(item.id);
          if (!replacement) return [item];
          replacements.delete(item.id);
          return replacement.pending || replacement.animationUrl ? [replacement] : [];
        });
        return [...updated, ...Array.from(replacements.values()).filter((item) => item.pending || item.animationUrl)];
      });
    });
    entryEffectsRef.current = effects;
    if (newEntryRoomRef.current === `${roomId}:${roomVersion}` && user?.id) {
      newEntryRoomRef.current = null;
      effects.enqueue([String(user.id)]);
    }
    let memberFrames = new Map<string, AvatarFrame | null>();
    let memberBubbles = new Map<string, AvatarFrame | null>();
    const memberEvents = createMemberSnapshotEvents();
    let refreshing = false;
    let lastRoomMembers: Awaited<ReturnType<typeof voiceRoomApi.getRoomMembers>>["members"] = [];
    let refreshAgain = false;
    let micRequest: Promise<ChannelMicState> | null = null;
    function loadMic() {
      if (!micRequest) {
        micRequest = channelRoomApi.micState(roomId, accessToken).then((snapshot) => {
          if (active) {
            setMic((current) => acceptChannelMicState(current, snapshot, roomId, roomVersion));
          }
          return snapshot;
        }).finally(() => { micRequest = null; });
      }
      return micRequest;
    }
    async function refresh() {
      if (refreshing) {
        // 已有刷新在途（本次调用并入其结果），不算失败
        refreshAgain = true;
        return true;
      }
      refreshing = true;
      const requestStartedAt = Date.now();
      try {
        const [snapshot, memberSnapshot, appearanceSnapshot, roles, stats, roomPermissions] = await Promise.all([
          loadMic(),
          voiceRoomApi.getRoomMembers(roomId, roomVersion, accessToken).catch(() => null),
          channelRoomApi.members(roomId, accessToken).catch(() => null),
          fetchChannelMemberRoles(chatroomId).catch(() => null),
          clubId ? channelRoomApi.stats(clubId).catch(() => null) : Promise.resolve(null),
          channelRoomApi.permissions(roomId, accessToken).catch(() => null),
        ]);
        // 成员接口失败时沿用上次快照，避免把临时拉取失败误判为离房。
        if (Array.isArray(memberSnapshot?.members)) {
          lastRoomMembers = memberSnapshot.members.filter((member) => member && typeof member === "object");
        }
        const roomMembers = lastRoomMembers;
        // 过滤空 userId：空麦位若带回 null/undefined 会被 String() 变成幽灵成员行
        // 成员快照成功时以在房名单为准，旧麦位不能复活已退出用户；失败才沿用上次名单和麦位。
        const snapshotIds = [...new Set([...roomMembers.map((member) => String(member.userId)),
          ...(memberSnapshot ? [] : snapshot.seats.map((seat) => String(seat.userId)))])]
          .filter((id) => id && id !== "null" && id !== "undefined");
        const ids = memberEvents.apply(snapshotIds, requestStartedAt);
        await useUserProfileStore.getState().hydrateProfiles(ids, accessToken);
        const activeRoom = useVoiceRoomSessionStore.getState().activeRoom;
        if (!active || useAuthStore.getState().accessToken !== accessToken || useAuthStore.getState().user?.id !== user?.id
          || activeRoom?.roomId !== roomId || String(activeRoom.roomVersion) !== String(roomVersion)) {
          return false;
        }
        memberFrames = mergeChannelMemberFrames(ids, memberFrames, Array.isArray(appearanceSnapshot) ? appearanceSnapshot : null);
        memberBubbles = mergeChannelMemberBubbles(ids, memberBubbles, Array.isArray(appearanceSnapshot) ? appearanceSnapshot : null);
        if (roles) {
          memberRolesRef.current = { chatroomId, roles };
        }
        const currentRoles = roles ?? (memberRolesRef.current?.chatroomId === chatroomId ? memberRolesRef.current.roles : {});
        const profiles = useUserProfileStore.getState().byId;
        const appearanceById = new Map((Array.isArray(appearanceSnapshot) ? appearanceSnapshot : []).map((member) => [String(member.userId), member.appearance]));
        setError("");
        const count = stats?.rooms.find((item) => String(item.roomId) === roomId && String(item.roomVersion) === String(roomVersion))?.onlineCount;
        if (count != null) {
          setOnlineCount(count);
        }
        // 拉取成功才覆盖：失败保留上次权限展示，由后续刷新重试
        if (roomPermissions) {
          permissionsRef.current = roomPermissions;
          setPermissions(roomPermissions);
        }
        setPermissionsReady(true);
        // 资料补全也会等待网络，应用时再次重放这期间的成员事件。
        setMembers(memberEvents.apply(ids, requestStartedAt).map((id) => {
          const member = roomMembers.find((item) => String(item.userId) === id);
          const role = currentRoles[id];
          return { userId: id, nickname: profiles[id]?.nickname || member?.nickname, headImage: profiles[id]?.headImage || member?.avatar, avatarFrame: memberFrames.get(id), chatBubble: memberBubbles.get(id), badges: appearanceById.get(id)?.badges, roleName: role?.name, roleCode: role?.code, roleWeight: role?.weight ?? 0 };
        }));
        // 入房提示音基线只在首刷播种一次（此后 refresh 仅扩张，LEAVE 单独移除）：
        // 后续轮次若反复重建，会把中途退出又进入的成员重新拦进基线，导致其再次进入不响
        if (!joinSoundBaselineSeeded) {
          ids.forEach((id) => { joinSoundBaseline.add(id); });
          joinSoundBaselineSeeded = true;
        }
        return true;
      } catch (cause) {
        if (active) {
          setPermissionsReady(true);
          setError(cause instanceof Error ? cause.message : "房间状态加载失败");
        }
        return false;
      } finally {
        refreshing = false;
        if (refreshAgain && active) {
          refreshAgain = false;
          refresh();
        }
      }
    }
    refresh();
    // 供弹窗打开时手动补拉最新麦位快照（effect 重挂后指向最新 refresh 实例）
    refreshMicRef.current = async () => {
      try {
        await loadMic();
        return active;
      } catch {
        return false;
      }
    };
    // 供在房人员弹窗打开时全量补拉（effect 重挂后指向最新 refresh 实例）
    refreshRoomRef.current = async () => {
      try {
        return await refresh();
      } catch {
        return false;
      }
    };
    // 30s 周期对账（对齐 voice-room 的 useVoiceRoomMembersReconcile watchdog）：融云聊天室成员
    // 事件不存离线，断网/重连期间漏掉的进出事件没有别的推送来源，周期重拉快照是最终兜底
    const watchdog = setInterval(() => { refresh(); }, 30_000);
    const stopEntries = subscribeRongChatRoomEntries((id) => {
      if (id === chatroomId) {
        refresh();
        refreshRoomConfig();
      }
    });
    const stopMembers = subscribeVoiceChatMembers((id, actions) => {
      if (id !== chatroomId || !active) {
        return;
      }
      effects.enqueue(actions.filter((action) => action.actionType === 1 && action.userId && String(action.userId) !== String(user?.id) && action.userId !== "invite").map((action) => String(action.userId)));
      memberEvents.record(actions);
      // 有人真实进入大厅的提示音（对齐 PC 端 notifyChannelMemberJoined）：事件到达时同步判定——
      // 基线成员的补推 JOIN 静默；其余 JOIN 按成员 3 秒去重窗口响（只信 canManageRoom 权限镜像），
      // 不再等 refresh 落地校验「成员仍在」：旧快照会提前消费待提醒名单，成员快速退出再进入时
      // 两次进入都会被漏掉。LEAVE 仅用于移出基线，其丢失不影响后续进入的提醒
      const selfUserId = String(user?.id ?? "");
      for (const item of actions ?? []) {
        const userId = item?.userId ? String(item.userId) : "";
        if (!userId || userId === selfUserId) {
          continue;
        }
        if (item.actionType === CHANNEL_MEMBER_ACTION_JOIN) {
          if (!joinSoundBaselineSeeded || joinSoundBaseline.has(userId)) {
            continue;
          }
          const now = Date.now();
          if (now - (joinSoundPlayedAt.get(userId) ?? 0) < CHANNEL_JOIN_SOUND_REPEAT_GAP_MS) {
            continue;
          }
          joinSoundPlayedAt.set(userId, now);
          if (permissionsRef.current?.canManageRoom) {
            playChannelJoinSound();
          }
        } else if (item.actionType === CHANNEL_MEMBER_ACTION_LEAVE) {
          joinSoundBaseline.delete(userId);
        }
      }
      // 进出房系统提示（对齐 PC 端 noticeRoomMemberChange）：在移出离房成员前读取 membersRef 快照，
      // 确保离开提示能拿到离房前昵称与头像；资料缺失时先用「用户{id}」占位并后台补全
      const selfId = user?.id != null ? String(user.id) : "";
      const { tips } = buildChannelMemberChangeNotice({
        roomId,
        roomVersion,
        selfId,
        members: membersRef.current,
        actions,
      });
      if (tips.length > 0) {
        const profiles = useUserProfileStore.getState().byId;
        const enriched = tips.map((tip) => {
          const profile = tip.userId ? profiles[tip.userId] : undefined;
          return { ...tip, nickname: tip.nickname === `用户${tip.userId}` ? profile?.nickname || tip.nickname : tip.nickname, avatar: tip.avatar || profile?.headImage };
        });
        setMessages((items) => [...items, ...enriched].slice(-500));
        const userIds = Array.from(new Set(enriched.filter((tip) => !tip.avatar || tip.nickname === `用户${tip.userId}`).map((tip) => String(tip.userId))));
        useUserProfileStore.getState().hydrateProfiles(userIds, accessToken);
      }
      const leftIds = new Set(actions.filter((action) => action.actionType === 2).map((action) => String(action.userId)));
      if (leftIds.size) {
        setMembers((items) => items.filter((member) => !leftIds.has(String(member.userId))));
      }
      refresh();
    });
    // 资料请求可能已由成员刷新发起；监听缓存写入，确保退房后仍能补全通知快照。
    const stopProfileUpdates = useUserProfileStore.subscribe((state, previous) => {
      if (state.byId === previous.byId || !active) {
        return;
      }
      setMessages((items) => items.map((item) => {
        if (!item.id.startsWith("member-change:") || !item.userId) {
          return item;
        }
        const profile = state.byId[item.userId];
        if (!profile) {
          return item;
        }
        const nickname = item.nickname === `用户${item.userId}` ? profile.nickname || item.nickname : item.nickname;
        const avatar = item.avatar || profile.headImage || undefined;
        return nickname === item.nickname && avatar === item.avatar ? item : { ...item, nickname, avatar };
      }));
    });
    // 指定单的私聊卡是持久消息而非命令。仅接收在房期间的新消息，核对付款人和房间后同步到房内。
    const stopPrivateOrderMessages = subscribeRongMessageEvents((peerId, message) => {
      if (message.kind !== "roomOrderInvite" || message.isMine || message.receivedOffline || !user?.id) {
        return;
      }
      channelRoomApi.orderInvite(message.inviteId, accessToken).then((invite) => {
        const currentRoom = useVoiceRoomSessionStore.getState().activeRoom;
        if (!active || useAuthStore.getState().accessToken !== accessToken
          || String(useAuthStore.getState().user?.id) !== String(user.id)
          || currentRoom?.roomId !== roomId || currentRoom.roomVersion !== roomVersion
          || String(invite.roomId) !== roomId || String(invite.buyerUserId) !== String(user.id)
          || String(invite.creatorUserId) !== String(peerId) || invite.dispatchType !== "DESIGNATED") {
          return;
        }
        queryClient.setQueryData<ChannelOrderInvite>(["room-order-invite", String(invite.inviteId), user.id], (previous) =>
          !previous || Number(invite.version ?? 0) >= Number(previous.version ?? 0) ? invite : previous);
        setMessages((items) => {
          if (items.some((item) => item.orderInviteId === String(invite.inviteId))) {
            return items;
          }
          return [...items, { id: `room-order-live:${message.id}`, userId: String(invite.creatorUserId), nickname: invite.creatorNickname, avatar: invite.creatorAvatar ?? undefined, text: "代客下单邀请", orderInviteId: String(invite.inviteId), kind: "chat" as const, sentAt: message.sentAt }];
        });
      }).catch(() => {});
    });

    const unsubscribe = subscribeVoiceChatMessages((targetId, message) => {
      if (targetId === chatroomId) {
        if (message.orderInviteId) {
          queryClient.invalidateQueries({ queryKey: ["room-order-invite", message.orderInviteId, user?.id] });
        }
        // localId 一并去重：自己发送的消息回执到达时替换掉本地回显，避免重复。
        // 历史气泡是发出那一刻的定格：服务端代发的公屏消息只带 senderUserId、不带昵称头像，
        // 必须在消息到达的这一刻把当时的资料（同订单旧消息的快照 → 当前在房成员）固化到消息上，
        // 之后渲染只读消息自身，不再查「当前在房成员」——否则接待退房后历史气泡的头像/角色标签会跟着消失
        setMessages((items) => {
          const previous = message.orderInviteId
            ? items.find((item) => item.orderInviteId && item.orderInviteId === message.orderInviteId)
            : undefined;
          const member = message.userId ? membersRef.current.find((entry) => String(entry.userId) === String(message.userId)) : undefined;
          const merged: VoiceRoomMessage = {
            ...message,
            kind: "chat" as const,
            nickname: message.nickname || previous?.nickname || member?.nickname,
            avatar: message.avatar || previous?.avatar || member?.headImage,
            avatarFrame: previous?.avatarFrame !== undefined ? previous.avatarFrame : member?.avatarFrame,
            roleName: previous?.roleName || member?.roleName,
            roleCode: previous?.roleCode || member?.roleCode,
          };
          return [...items.filter((item) => item.id !== merged.id && item.id !== message.localId && !(message.orderInviteId && item.orderInviteId === message.orderInviteId)), merged];
        });
      }
    });
    // 频道事件命令（上麦/下麦/被房管请下麦的公屏提示与排队私有提醒）：对齐 PC 端 CHANNEL_EVENT 分支，
    // 校验发送方、时效与房间实例后落成系统提示；正文前缀的用户 ID 在到达时刻从成员表镜像解析昵称，
    // 同一 eventId 只落一条（融云可能重复投递）
    const stopChannelEvents = subscribeRongCommands((command) => {
      if (!active) {
        return;
      }
      const notice = buildChannelEventNotice({
        command,
        roomId,
        roomVersion,
        nicknameOf: (userId) => membersRef.current.find((member) => String(member.userId) === userId)?.nickname,
      });
      if (!notice) {
        return;
      }
      setMessages((items) => items.some((item) => item.id === notice.id) ? items : [...items, notice].slice(-500));
    });
    return () => { active = false; effects.dispose(); entryEffectsRef.current = null; setEntryEffect(null); setMounts([]); messagesRoomRef.current = undefined; refreshMicRef.current = null; refreshRoomRef.current = null; clearInterval(watchdog); stopCachedAppends(); stopEntries(); stopMembers(); stopProfileUpdates(); stopPrivateOrderMessages(); stopChannelEvents(); unsubscribe(); };
  }, [currentRoomId, currentRoomVersion, room?.rongChatroomId, token, clubId, queryClient, user?.id, setMessages, refreshRoomConfig]);

  const orderMessageIds = JSON.stringify([...new Set(messages.flatMap((message) => message.orderInviteId ? [message.orderInviteId] : []))].sort());
  const orderPollOffsetRef = useRef(0);
  useEffect(() => {
    if (!token || !user?.id || !room?.id) {
      return;
    }
    let active = true;
    let refreshing = false;
    const orderScope = `${user.id}:${room.id}:${room.roomVersion}`;
    const ids = JSON.parse(orderMessageIds) as string[];
    const refreshOrders = () => {
      if (refreshing) {
        return;
      }
      refreshing = true;
      const count = Math.min(ids.length, 20);
      const selected = Array.from({ length: count }, (_, index) => ids[(orderPollOffsetRef.current + index) % ids.length]);
      if (ids.length) { orderPollOffsetRef.current = (orderPollOffsetRef.current + count) % ids.length; }
      Promise.allSettled([channelRoomApi.orderInvites(String(room.id), token), ...selected.map((id) => channelRoomApi.orderInvite(id, token))]).then((results) => {
        if (!active) {
          return;
        }
        const fetched = results.flatMap((result) => result.status === "fulfilled" ? Array.isArray(result.value) ? result.value : [result.value] : []).filter((item) => item && typeof item === "object" && item.inviteId != null);
        fetched.forEach((item) => {
          if (item && item.inviteId != null && String(item.roomId) === String(room.id) && canViewRoomOrder(item, user.id)) {
            queryClient.setQueryData<ChannelOrderInvite>(["room-order-invite", String(item.inviteId), user.id], (previous) => !previous || Number(item.version ?? 0) >= Number(previous.version ?? 0) ? item : previous);
          }
        });
        // 轮询按版本更新本人可见的订单卡片。
        setOrders((current) => {
          const previous = orderScopeRef.current === orderScope ? current : [];
          orderScopeRef.current = orderScope;
          const byId = new Map(previous.filter((item) => String(item.roomId) === String(room.id)).map((item) => [String(item.inviteId), item]));
          fetched.filter((item) => String(item.roomId) === String(room.id)).forEach((item) => {
            const existing = byId.get(String(item.inviteId));
            if (!existing || Number(item.version ?? 0) >= Number(existing.version ?? 0)) {
              byId.set(String(item.inviteId), item);
            }
          });
          return [...byId.values()].filter((item) => canViewRoomOrder(item, user.id)).slice(-300);
        });
        // 未参与派单的房间成员没有邀请详情权限，公屏使用消息摘要展示。
        setOrderError(results.some((result) => result.status === "rejected" && !(result.reason instanceof Error && result.reason.message === "邀请不存在") && !(result.reason instanceof ApiError && (result.reason.status === 403 || result.reason.status === 404 || result.reason.code === "RESOURCE_NOT_FOUND"))) ? "部分发单通知加载失败" : "");
      }).finally(() => { refreshing = false; });
    };
    refreshOrders();
    const timer = setInterval(refreshOrders, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [orderMessageIds, token, user?.id, room?.id, room?.roomVersion, queryClient]);

  // 麦位操作：返回操作后的最新快照（失败/被并发丢弃时返回 null），
  // 连麦审批的批量同意依赖返回值逐条推进，与 PC 端 mutate(accept(result)) 同口径
  const operate = useCallback(async (action: { type: string; seatNo?: number; micId?: string; entryId?: string; offerId?: string; userId?: string; muted?: boolean }): Promise<ChannelMicState | null> => {
    if (!room || !token || operationRef.current) {
      return null;
    }
    // 对齐 PC 端 operate：下麦先停本地采集，再等服务端快照回来确认
    if (action.type === "DOWN") {
      muteVoiceRtc(true);
    }
    operationRef.current = true;
    try {
      const snapshot = await channelRoomApi.operateMic(String(room.id), room.roomVersion, token, action);
      if (activeRef.current) {
        setMic((current) => acceptChannelMicState(current, snapshot, String(room.id), room.roomVersion));
      }
      return snapshot;
    } catch (cause) {
      if (activeRef.current) {
        setError(cause instanceof Error ? cause.message : "麦位操作失败");
        try {
          const snapshot = await channelRoomApi.micState(String(room.id), token);
          if (activeRef.current) {
            setMic((current) => acceptChannelMicState(current, snapshot, String(room.id), room.roomVersion));
          }
        } catch {
          // 保留操作错误，等待后续房间事件或重试更新状态。
        }
      }
      return null;
    } finally {
      operationRef.current = false;
    }
  }, [room, token]);

  // 管理员一键拒绝全部待审批连麦申请（对齐 PC 端 useChannelMic.rejectAllMicApplications）：
  // 批次范围由服务端持锁时确定，成功同样以返回的最新快照为准
  const rejectAllMic = useCallback(async (): Promise<boolean> => {
    if (!room || !token || operationRef.current) {
      return false;
    }
    operationRef.current = true;
    try {
      const snapshot = await channelRoomApi.rejectAllMic(String(room.id), room.roomVersion, token);
      if (activeRef.current) {
        setMic((current) => acceptChannelMicState(current, snapshot, String(room.id), room.roomVersion));
      }
      return true;
    } catch (cause) {
      if (activeRef.current) {
        setError(cause instanceof Error ? cause.message : "操作失败，请稍后重试");
      }
      return false;
    } finally {
      operationRef.current = false;
    }
  }, [room, token]);

  // 麦位快照手动刷新（引用稳定，供弹窗 visible effect 依赖），实际逻辑由房间 effect 注入 refreshMicRef；
  // 返回本次补拉是否成功，弹窗据此展示失败重试态
  const refreshMic = useCallback(async (): Promise<boolean> => {
    const refresh = refreshMicRef.current;
    if (!refresh) {
      return false;
    }
    return refresh();
  }, []);

  // 房间状态全量手动刷新（引用稳定），实际逻辑由房间 effect 注入 refreshRoomRef；
  // 在房人员弹窗打开时调用，让标题人数与列表成员同批刷新
  const refreshRoom = useCallback(async (): Promise<boolean> => {
    const refresh = refreshRoomRef.current;
    if (!refresh) {
      return false;
    }
    return refresh();
  }, []);

  // 麦克风开关（对齐 PC 端 useChannelMic.setMicOpen）：未上麦只记录偏好；在麦时同步服务端席位闭麦状态。
  // 开麦须等恢复流程完成凭证与角色切换、并由 SDK 确认发布成功后才算生效，不提前提示成功。
  const setMicOpen = useCallback(async (open: boolean): Promise<ChannelMicSwitchResult> => {
    const seat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
    const previousOpen = seat ? !seat.muted : micOpenPreference;
    const publishSeqBefore = publishRequestedRef.current.seq;
    micClosedByUserRef.current = !open;
    setMicSuppressed(!open);
    if (!open) {
      // 闭麦立即停止发送，不等待网络；断线时也要能让用户关掉麦克风
      muteVoiceRtc(true);
      settleMicPublish(false);
    }
    setMicOpenPreference(open);
    if (seat && seat.muted === open) {
      const result = await operate({ type: "MUTE", micId: seat.micId, muted: !open });
      if (!result) {
        if (open) {
          micClosedByUserRef.current = true;
          setMicSuppressed(false);
          setMicOpenPreference(previousOpen);
          return "failed";
        }
        // 本地已闭麦但服务端席位仍是开麦：保持本地闭麦，并明确告知同步失败
        return "closed-unsynced";
      }
    }
    if (!seat) {
      return "preferred";
    }
    if (!open) {
      return "applied";
    }
    // 服务端已接受开麦：带着「立即开麦」意图唤醒恢复流程，等它完成凭证、角色切换并发起发布后再反馈
    await requestChannelMediaSync({ inspect: true, openMic: true });
    if (isVoiceRtcPublishing()) {
      return "applied";
    }
    if (publishRequestedRef.current.seq === publishSeqBefore) {
      // 恢复流程未能发起发布（未连上、资格未就绪或已安排重试）
      return "failed";
    }
    // 发布请求已被 SDK 接受，但尚未上报发布状态：再等一小会儿，到时仍未上报按已开麦处理，
    // 避免把正常的通话误报为失败
    const reported = await Promise.race([
      waitForMicPublish(),
      new Promise<"unreported">((resolve) => setTimeout(() => resolve("unreported"), MIC_PUBLISH_REPORT_WAIT_MS)),
    ]);
    return reported === false ? "failed" : "applied";
  }, [mic, micOpenPreference, user?.id, operate, waitForMicPublish, settleMicPublish]);

  // 上麦后自动对齐（对齐 PC 端 alignedMicId watcher）：服务端席位默认闭麦，
  // 上麦前预设了开麦偏好时，上新席位后自动发 MUTE 把闭麦状态对齐成偏好；每个席位只同步一次
  useEffect(() => {
    const seat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
    const seatMicId = seat?.micId ?? null;
    if (!seatMicId) {
      if (alignedMicIdRef.current) {
        muteVoiceRtc(true);
      }
      alignedMicIdRef.current = null;
      previousSeatMutedRef.current = null;
      return;
    }
    if (alignedMicIdRef.current === seatMicId) {
      if (typeof seat?.muted === "boolean" && previousSeatMutedRef.current !== seat.muted) {
        previousSeatMutedRef.current = seat.muted;
        if (seat.muted) {
          muteVoiceRtc(true);
        }
      }
      return;
    }
    alignedMicIdRef.current = seatMicId;
    previousSeatMutedRef.current = seat?.muted ?? null;
    if (typeof seat?.muted === "boolean" && seat.muted === micOpenPreference) {
      void operate({ type: "MUTE", micId: seatMicId, muted: !micOpenPreference });
    }
  }, [mic, user?.id, micOpenPreference, operate]);

  const selfMediaSeat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
  const selfMediaMicId = selfMediaSeat?.micId;
  const selfMediaMuted = selfMediaSeat?.muted;
  const mediaUserId = user?.id;
  const activeRongChatroomId = room?.rongChatroomId;

  useEffect(() => {
    selfSeatRef.current = selfMediaSeat ? { micId: selfMediaSeat.micId, muted: selfMediaSeat.muted } : null;
  }, [selfMediaMicId, selfMediaMuted]);

  // 服务端席位确认闭麦或本人已下麦后，本地闭麦的覆盖标记失效：渲染期按最新席位复位，不额外触发一次 effect 更新
  if (micSuppressed && (!selfMediaMicId || selfMediaMuted)) {
    setMicSuppressed(false);
  }

  /** 大厅回到未在房：清掉上一房间的界面状态，下一次进入流程会重新加载 */
  const resetRoomView = useCallback(() => {
    setRoom(null);
    setMic(null);
    setMembers([]);
    clearSpeaking();
  }, [clearSpeaking]);

  // ===================== 语音连接协调 =====================
  // 首次接入之后的续期、断线恢复、上下麦资格复核共用一条流程（对齐 PC 端 useRtcRecovery 与 useChannelMic.syncMedia）：
  // 先看本地连接是否已满足当前麦位，需要时才向后端重新准入；已连接只换凭证、切角色，断开才重入。
  useEffect(() => {
    if (!currentRoomId || !currentRoomVersion || !token || !mediaUserId || !activeRongChatroomId) {
      return;
    }
    const session = useVoiceRoomSessionStore.getState().activeRoom;
    // 进房流程尚未写入会话、或会话已被清理：没有可恢复的连接
    if (!session || session.roomId !== currentRoomId || session.roomVersion !== currentRoomVersion) {
      return;
    }
    const roomId = currentRoomId;
    const roomVersion = currentRoomVersion;
    const accessToken = token;
    const rongChatroomId = activeRongChatroomId;
    // 会话有效性按房间实例与登录态判断：会话对象会被多端同步整体替换，不能比较引用
    const valid = () => {
      const active = useVoiceRoomSessionStore.getState().activeRoom;
      return !isChannelMediaExiting() && Boolean(active) && active?.roomId === roomId
        && active.roomVersion === roomVersion && useAuthStore.getState().accessToken === accessToken;
    };
    appliedMediaKeyRef.current = null;
    forceRejoinRef.current = false;
    reconnectingSinceRef.current = null;
    publishRequestedRef.current.at = 0;

    /** 「房间实例 + 本人席位 + 开麦意愿」标识：相同标识且连接健康时不重复请求准入 */
    const mediaKey = (seat: MediaSeat) => JSON.stringify([roomId, roomVersion, seat?.micId ?? null, seat?.muted ?? null, micClosedByUserRef.current]);
    /** 在麦、席位开麦且用户没有主动闭麦时才应该发布本地音频 */
    const isPublishWanted = (seat: MediaSeat) => Boolean(seat?.micId) && seat?.muted === false && !micClosedByUserRef.current;
    /**
     * 发布是否符合预期（仅在本应发布时才有要求）：
     * - SDK 上报发布成功：符合；
     * - SDK 从未上报过发布状态，或刚发起发布仍在观察窗口内：不重复请求准入；
     * - 其余情况说明发布没有生效（例如被服务端收回发布资格），需要重新应用。
     */
    const isPublishSettled = (publishState: number | null) => {
      if (publishState === PUBLISH_STATE_PUBLISHED || publishState === null) {
        return true;
      }
      return Date.now() - publishRequestedRef.current.at < PUBLISH_SETTLE_GRACE_MS;
    };

    /** 终止状态（关房、实例变更、封禁）：不再自动恢复，清理连接并回到未在房 */
    async function terminate(message: string) {
      beginChannelMediaExit();
      muteVoiceRtc(true);
      setVoiceConnection("failed");
      setError(message);
      resetRoomView();
      useVoiceRoomSessionStore.getState().clearActiveRoom(roomId);
      await Promise.allSettled([leaveVoiceRtc(), leaveVoiceChatRoom(rongChatroomId)]);
    }

    async function run(intent: ChannelMediaIntent) {
      if (!valid()) {
        return;
      }
      const seat = selfSeatRef.current;
      // 等待网络期间不误发声：不在麦或席位闭麦时立即停止发送
      if (!seat?.micId || seat.muted) {
        muteVoiceRtc(true);
      }
      const snapshot = getVoiceRtcSnapshot();
      // 连接、角色与发布都已满足当前麦位，且没有续期或重新核对的要求：不发请求
      if (!intent.renew && !intent.inspect && !forceRejoinRef.current && snapshot.connected
          && appliedMediaKeyRef.current === mediaKey(seat)
          && (!isPublishWanted(seat) || isPublishSettled(snapshot.publishState))) {
        return;
      }
      if (snapshot.connected) {
        reconnectingSinceRef.current = null;
      } else if (!intent.renew && !forceRejoinRef.current && snapshot.connection === "connecting") {
        // SDK 自行重连期间不打断；超出观察窗口才主动重入
        reconnectingSinceRef.current ??= Date.now();
        if (Date.now() - reconnectingSinceRef.current < RTC_RECONNECT_GRACE_MS) {
          return;
        }
        forceRejoinRef.current = true;
      } else {
        // 已断开，或凭证问题使 SDK 无法自行恢复：用新凭证重入
        forceRejoinRef.current = true;
      }

      // 发布资格只信服务端：每次准入都由后端按实时麦位重新签发凭证与角色
      const access = await voiceRoomApi.getRtcToken(roomId, roomVersion, accessToken);
      if (!valid()) {
        return;
      }
      const accessKind = classifyRtcAccess(access);
      if (accessKind === "terminal") {
        scheduler.stop();
        await terminate(rtcAccessTerminalMessage(access));
        return;
      }
      // 暂时不在融云聊天室：等待 SDK 自动重入后由退避重试恢复，不按退房处理
      if (accessKind !== "ready") {
        throw new Error(access.accessMessage || "聊天室连接恢复中，请稍候");
      }
      const rtcToken = access.token || access.rtcToken;
      const rtcChannel = access.channelName || access.rtcChannelName;
      if (!rtcToken || !rtcChannel || (access.role !== "BROADCASTER" && access.role !== "AUDIENCE")) {
        throw new Error("获取语音资格失败，请稍后重试");
      }
      const role = access.role;
      // 服务端资格与本地席位不一致说明麦位快照已过期：以后端为准应用，同时补拉快照让界面收敛
      if ((role === "BROADCASTER") !== Boolean(seat?.micId)) {
        const refreshMic = refreshMicRef.current;
        if (refreshMic) {
          void refreshMic().catch(() => {});
        }
      }
      if (forceRejoinRef.current) {
        // 断线、凭证失效或角色切换未获 SDK 确认后的重入：必须重建连接，
        // 否则幂等分支会一直留在观众连接上，出现"已上麦但没有声音"
        const joined = await joinVoiceRtc({ appId: access.appId, token: rtcToken, channelName: rtcChannel, uid: Number(access.uid || access.agoraUid || mediaUserId), live: true, role, callbacks: rtcCallbacks, force: true });
        if (!joined) {
          throw new Error("语音连接恢复失败，请稍后重试");
        }
        if (!valid()) {
          return;
        }
        forceRejoinRef.current = false;
        // 重入成功后重新计时：之后若再次观测到「连接中」，从新的时刻开始计算观察窗口
        reconnectingSinceRef.current = null;
        setVoiceConnection("connected");
      } else if (!(await applyVoiceRtcRole(rtcChannel, rtcToken, role))) {
        // 角色或凭证未能在原连接上生效：下一次按重入恢复，不在原连接上反复尝试
        forceRejoinRef.current = true;
        throw new Error("更新语音资格失败，请稍后重试");
      }
      if (!valid()) {
        return;
      }
      // 按服务端资格与用户此刻的意愿收口本地发送：只有主播、席位开麦且用户未主动闭麦时才发布。
      // 意愿必须在等待之后重新读取，期间用户可能已经闭麦
      const shouldPublish = role === "BROADCASTER" && (intent.openMic || isPublishWanted(selfSeatRef.current));
      const muteResult = muteVoiceRtc(!shouldPublish);
      if (shouldPublish && muteResult !== 0) {
        throw new Error("开启语音发送失败，请稍后重试");
      }
      if (!valid()) {
        return;
      }
      if (shouldPublish) {
        publishRequestedRef.current = { at: Date.now(), seq: publishRequestedRef.current.seq + 1 };
      }
      appliedMediaKeyRef.current = mediaKey(selfSeatRef.current);
      // 每次准入成功后确认设备归属（对齐 PC 端 session/confirm）；失败不阻断，由后续恢复补确认
      void confirmVoiceDevice(accessToken, roomId, roomVersion).catch(() => {});
      if (shouldPublish && isVoiceRtcPublishing()) {
        settleMicPublish(true);
      }
    }

    const scheduler = createChannelMediaScheduler({ run: (intent) => run(intent) });
    bindChannelMediaScheduler(scheduler);
    scheduler.request({ inspect: true });
    // 后台巡检：只读本地快照，健康时直接返回；退避等待期间不抢占
    const watchdog = setInterval(() => {
      scheduler.request({}, true);
    }, RTC_WATCHDOG_INTERVAL_MS);
    // 回到前台：网络可能已恢复或凭证已过期，立即核对一次
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        scheduler.request({ inspect: true });
      }
    });
    return () => {
      scheduler.stop();
      bindChannelMediaScheduler(null);
      clearInterval(watchdog);
      appStateSubscription.remove();
    };
  }, [currentRoomId, currentRoomVersion, token, mediaUserId, activeRongChatroomId, rtcCallbacks, settleMicPublish, resetRoomView]);

  // 麦位变化（上下麦、开闭麦、被踢下麦、被管理员下麦）：先立即停止不该有的发送，再复核资格
  useEffect(() => {
    if (!currentRoomId) {
      return;
    }
    if (!selfMediaMicId || selfMediaMuted) {
      muteVoiceRtc(true);
    }
    if (!selfMediaMicId) {
      settleMicPublish(false);
    }
    requestChannelMediaSync({ inspect: true });
  }, [currentRoomId, selfMediaMicId, selfMediaMuted, settleMicPublish]);

  // 会话被外部结束（被踢、被拉黑、多端同步校正、其它设备接管）：停止恢复并清理两个 SDK，大厅回到未在房状态。
  // 主动退出、切房与终止状态会先置位退出意图并自行收尾，这里不重复处理。
  useEffect(() => {
    if (!room) {
      return;
    }
    const roomId = String(room.id);
    const roomVersion = String(room.roomVersion);
    const kickedRongChatroomId = room.rongChatroomId;
    return useVoiceRoomSessionStore.subscribe((state) => {
      const active = state.activeRoom;
      if (isChannelMediaExiting() || (active && active.roomId === roomId && active.roomVersion === roomVersion)) {
        return;
      }
      // 先置位退出意图再清理：在途的进房、续期、切角色立即失效
      beginChannelMediaExit();
      stopChannelMediaScheduler();
      muteVoiceRtc(true);
      setVoiceConnection("failed");
      setMicSuppressed(false);
      settleMicPublish(false);
      const kicked = useVoiceRoomSessionStore.getState().lastKickedRoom;
      setError((current) => current || (kicked?.roomId === roomId ? "你已被移出房间" : "已退出房间"));
      resetRoomView();
      // 被踢/解散/多端接管：房间会话已不存在，直接关闭房间浮层——
      // 与右上角关闭同效但无确认步骤（服务端成员已移除，不调 leave 接口）
      useChannelWindow.getState().close();
      void Promise.allSettled([
        leaveVoiceRtc(),
        kickedRongChatroomId ? leaveVoiceChatRoom(kickedRongChatroomId) : Promise.resolve(),
      ]);
    });
  }, [room, settleMicPublish, resetRoomView]);

  const leave = useCallback(async () => {
    if (!room || !token) {
      return;
    }
    // 退出意图先行：在途的进房、续期、切角色与重连立即失效，不等待服务端退房
    beginChannelMediaExit();
    micClosedByUserRef.current = true;
    settleMicPublish(false);
    const isCurrent = () => {
      const active = useVoiceRoomSessionStore.getState().activeRoom;
      return useAuthStore.getState().accessToken === token && active?.roomId === String(room.id) && active.roomVersion === String(room.roomVersion);
    };
    if (isCurrent()) {
      muteVoiceRtc(true);
    }
    try {
      await voiceRoomApi.leave(String(room.id), room.roomVersion, token);
    } catch (error) {
      // 服务端退房失败：用户仍在房内，恢复调度后由调用方提示重试
      resumeChannelMedia();
      throw error;
    }
    if (isCurrent()) {
      const results = await Promise.allSettled([leaveVoiceRtc(), room.rongChatroomId ? leaveVoiceChatRoom(room.rongChatroomId, { retryOnFailure: isCurrent }) : Promise.resolve()]);
      results.forEach((result) => {
        if (result.status === "rejected") {
          logger.warn("channel.leave_cleanup_failed", { roomId: String(room.id), error: String(result.reason) });
        }
      });
      if (isCurrent()) {
        useVoiceRoomSessionStore.getState().clearActiveRoom(String(room.id));
      }
    }
  }, [room, token, settleMicPublish]);

  // 房间列表切房：预检目标房通过后才退当前房（对齐 PC 端「预检不退出原房」，密码错/需密码不打断在房状态以外的本地状态）；
  // 密码房由屏幕的输密弹窗先行校验后带密码调用（password 非空），此处预检失败若仍是密码类（如密码刚被改）
  // 则放行到进入流程由屏幕的进房输密弹窗兜底承接；其余失败留在当前房。
  // moveToken 为被移动成员的准入凭证（同意移动邀请后进入目标房专用），透传给预检与进房。
  // 返回 false 表示切房未发起（守卫/预检失败），移动邀请流程据此回报失败结果
  const switchRoom = useCallback(async (target: ChannelRoom, password?: string, moveToken?: string): Promise<boolean> => {
    const roomId = String(target.id);
    if (!clubId || !channelId || !token || busy) {
      return false;
    }
    if (room && String(room.id) === roomId) {
      return false;
    }
    try {
      await channelRoomApi.preflight(roomId, randomUUID(), token, password, moveToken);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "进入房间失败";
      if (moveToken || !message.includes("密码")) {
        setError(message);
        if (moveToken) {
          throw new Error(message);
        }
        showToast(message);
        return false;
      }
    }
    if (room) {
      // 切房先让旧房的恢复任务失效，再清理连接；
      // 服务端退房失败不阻断切房：本地连接必须清干净，残留的在房由进入流程重试退出
      beginChannelMediaExit();
      settleMicPublish(false);
      muteVoiceRtc(true);
      await Promise.allSettled([
        voiceRoomApi.leave(String(room.id), room.roomVersion, token),
        leaveVoiceRtc(),
        room.rongChatroomId ? leaveVoiceChatRoom(room.rongChatroomId) : Promise.resolve(),
      ]);
      useVoiceRoomSessionStore.getState().clearActiveRoom(String(room.id));
    }
    setPassword(password);
    setMoveToken(moveToken);
    setTargetRoomId(roomId);
    setPasswordBlockedRoom(null);
    setRoom(null);
    setBusy(true);
    setRevision((value) => value + 1);
    return true;
  }, [busy, clubId, channelId, room, token, settleMicPublish]);

  // 发送文字消息：与语聊房同链路——先本地回显，再融云聊天室直发（PC 端 sendRoomMessage 同一通道）
  const sendMessage = useCallback(async (text: string) => {
    const value = text.trim();
    if (!value || !room?.rongChatroomId || !token || !user?.id) {
      return;
    }
    const local: VoiceRoomMessage = {
      id: `local-${Date.now()}`,
      userId: String(user.id),
      nickname: user.nickname || "我",
      avatar: user.headImage,
      text: value,
      sentAt: Date.now(),
      kind: "chat",
    };
    setMessages((items) => [...items, local]);
    try {
      await sendVoiceChatMessage(room.rongChatroomId, value, chatSender(user), local.id);
    } catch {
      await useAppConfirm.getState().confirm({ title: "发送失败", message: "请稍后重试" });
    }
  }, [room, token, user]);

  // 发送图片消息：先上传自家 OSS 拿公网地址，再预置到消息 remote 直发（融云私有存储 URL 对端访问会 401）
  const sendImage = useCallback(async (imageUri: string) => {
    if (!room?.rongChatroomId || !token || !user?.id) {
      return;
    }
    const local: VoiceRoomMessage = {
      id: `local-${Date.now()}`,
      userId: String(user.id),
      nickname: user.nickname || "我",
      avatar: user.headImage,
      text: "",
      imageUrl: imageUri,
      sentAt: Date.now(),
      kind: "chat",
    };
    setMessages((items) => [...items, local]);
    try {
      const imageUrl = await uploadChatImage(token, imageUri);
      await sendVoiceChatImage(room.rongChatroomId, imageUri, imageUrl, chatSender(user), local.id);
    } catch {
      await useAppConfirm.getState().confirm({ title: "发送失败", message: "图片发送失败，请稍后重试" });
    }
  }, [room, token, user]);

  // 麦克风开关状态（对齐 PC 端 micOpen）：在麦以席位闭麦状态为准，未在麦看开麦偏好
  const selfSeat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
  const micOpen = selfSeat ? (!selfSeat.muted && !micSuppressed) : micOpenPreference;

  // 历史气泡的资料回填：屏幕卸载期间到达的消息（最小化时的公屏消息、代发的下单通知）不经过屏内的到达处理，
  // 可能没带上发送者资料。成员表每次更新后，把仍缺资料的消息用「此刻」的成员资料补齐并写死到消息上；
  // 只补缺的字段、不覆盖已有快照，所以气泡一旦有了资料就不再随成员进出变化
  useEffect(() => {
    if (!members.length) {
      return;
    }
    setMessages((items) => {
      let changed = false;
      const byId = new Map(members.map((member) => [String(member.userId), member]));
      const next = items.map((item) => {
        if (!item.userId || (item.nickname && item.avatar && item.roleName && item.roleCode && item.avatarFrame !== undefined)) {
          return item;
        }
        const member = byId.get(String(item.userId));
        if (!member) {
          return item;
        }
        const filled = {
          ...item,
          nickname: item.nickname || member.nickname,
          avatar: item.avatar || member.headImage,
          avatarFrame: item.avatarFrame !== undefined ? item.avatarFrame : member.avatarFrame,
          roleName: item.roleName || member.roleName,
          roleCode: item.roleCode || member.roleCode,
        };
        if (filled.nickname === item.nickname && filled.avatar === item.avatar && filled.avatarFrame === item.avatarFrame && filled.roleName === item.roleName && filled.roleCode === item.roleCode) {
          return item;
        }
        changed = true;
        return filled;
      });
      return changed ? next : items;
    });
  }, [members, setMessages]);

  return { room, mic, members, messages, orders, orderError, onlineCount, speaking, busy, voiceConnection, error, permissions, permissionsReady, operate, rejectAllMic, refreshMic, refreshRoom, micOpen, setMicOpen, leave, switchRoom, sendMessage, sendImage, mounts, finishMount, entryEffect, entryEffectLoaded, entryEffectFinished, entryEffectFailed, submitPassword: (value: string, blockedRoomId?: string) => { if (blockedRoomId) { setTargetRoomId(blockedRoomId); } setPassword(value); setRevision((number) => number + 1); }, retry: () => setRevision((value) => value + 1), targetRoomId, passwordBlockedRoom };
}

function joinedIdSafe(room: ChannelRoom, activeRoom: ActiveVoiceRoom | null) {
  return activeRoom?.roomId === String(room.id) && activeRoom.roomVersion === String(room.roomVersion);
}

/** 说话成员名单是否一致（Agora 回调按音量排序，顺序可能抖动，比较前先排序） */
function sameUidList(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
