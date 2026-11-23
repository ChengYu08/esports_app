import { useAuthStore } from "@esports/auth";
import { randomUUID } from "expo-crypto";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";

import { useUserProfileStore } from "@/features/auth/user-profile-store";
import { uploadChatImage } from "@/features/message/chat-image-upload";
import { initializeRongCloud, subscribeRongChatRoomEntries } from "@/features/message/rongcloud-im";
import { resolveVoiceRoomId, voiceRoomApi } from "@/features/voice-room/voice-room.api";
import { getCachedVoiceChatMessages, setCachedVoiceChatMessages } from "@/features/voice-room/voice-room-message-cache";
import { joinVoiceChatRoom, leaveVoiceChatRoom, sendVoiceChatImage, sendVoiceChatMessage, subscribeVoiceChatMessages, subscribeVoiceChatMembers } from "@/features/voice-room/voice-room-rongcloud";
import { joinVoiceRtc, leaveVoiceRtc, muteVoiceRtc, renewVoiceRtcToken } from "@/features/voice-room/voice-room-rtc";
import { useVoiceRoomSessionStore, type ActiveVoiceRoom } from "@/features/voice-room/voice-room-session";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { ApiError } from "@/core/network/api-client";

import { channelRoomApi, fetchClubChannelDirectory, getChannelRoomCandidates, type ChannelMicState, type ChannelOrderInvite, type ChannelRoom, type ChannelRoomPermissions } from "./api/channel.api";
import { fetchChannelMemberRoles } from "./channel-member-roles";
import { acceptChannelMicState } from "./channel-seat-state";
import { leaveActiveRoomForChannelInvite } from "./channel-invite-entry";

type Member = { userId: string; nickname?: string; headImage?: string; roleName?: string; roleCode?: string; roleWeight: number };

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
  const [members, setMembers] = useState<Member[]>([]);
  const [messages, setMessagesState] = useState<VoiceRoomMessage[]>([]);
  // 消息状态镜像进会话级缓存：发送回执按 localId 查缓存替换本地回显，
  // 不同步的话自己发的消息会一直停留在客户端临时 id 上（对齐语聊房 useVoiceRoomMessages）
  const messagesRoomRef = useRef<string | undefined>(undefined);
  const setMessages = useCallback((update: SetStateAction<VoiceRoomMessage[]>) => {
    setMessagesState((prev) => {
      const next = typeof update === "function" ? update(prev) : update;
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
  const [permissionsReady, setPermissionsReady] = useState(false);
  // 麦克风开麦偏好（对齐 PC 端 micOpenPreference）：未上麦时只记录偏好，上麦后自动对齐服务端席位闭麦状态
  const [micOpenPreference, setMicOpenPreference] = useState(false);
  // 已做过「席位闭麦状态 ↔ 开麦偏好」自动对齐的席位 micId：每个席位会话只同步一次，避免与人工开关互搏
  const alignedMicIdRef = useRef<string | null>(null);
  const previousSeatMutedRef = useRef<boolean | null>(null);
  const activeRef = useRef(true);
  const operationRef = useRef(false);
  // 麦位状态手动刷新入口：弹窗（连麦管理/排队列表）打开时补拉一次最新快照（对齐 PC 端打开即 refresh）；
  // 返回本次补拉是否成功，弹窗据此展示失败重试态
  const refreshMicRef = useRef<(() => Promise<boolean>) | null>(null);
  const memberRolesRef = useRef<{ chatroomId: string; roles: Awaited<ReturnType<typeof fetchChannelMemberRoles>> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    activeRef.current = true;
    async function enter() {
      setPermissions(null);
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
        const joined = await voiceRoomApi.getJoinedRoom(token);
        let joinedId = resolveVoiceRoomId(joined) || "";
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
            const restored = await voiceRoomApi.prepareJoin(joinedId, joined?.roomVersion ?? selected.roomVersion, token);
            prepared = { ...selected, ...joined, ...restored, id: joinedId };
          }
        } else {
          for (const candidate of candidates) {
            const requestId = randomUUID();
            try {
              await channelRoomApi.preflight(String(candidate.id), requestId, token, password, moveToken);
              if (!valid()) {
                return;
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
        session = { roomId, roomType: "CHANNEL", clubId, channelId, roomVersion: String(prepared.roomVersion), rongChatroomId: prepared.rongChatroomId, roomName: prepared.roomName || "频道大厅", creatorUserId: String(prepared.creatorUserId || ""), ownerName: "房间成员" };
        useVoiceRoomSessionStore.getState().beginRoomJoin(session);
        await joinVoiceChatRoom(token, prepared.rongChatroomId);
        joinedIm = true;
        if (!valid() || useVoiceRoomSessionStore.getState().joiningRoom !== session) {
          throw new Error("入房已取消");
        }
        const rtc = await voiceRoomApi.getRtcToken(roomId, prepared.roomVersion, token);
        if (rtc.accessStatus && rtc.accessStatus !== "READY") {
          throw new Error("语音频道当前不可加入");
        }
        const rtcToken = rtc.token || rtc.rtcToken;
        const rtcChannel = rtc.channelName || rtc.rtcChannelName || prepared.rtcChannelName;
        if (!rtcToken || !rtcChannel) {
          throw new Error("语音频道参数不完整");
        }
        if (!valid() || useVoiceRoomSessionStore.getState().joiningRoom !== session) {
          throw new Error("入房已取消");
        }
        const rtcJoined = await joinVoiceRtc({ appId: rtc.appId, token: rtcToken, channelName: rtcChannel, uid: Number(rtc.uid || rtc.agoraUid || user.id), callbacks: { onConnectionStateChanged: (state) => { if (!cancelled) { setVoiceConnection(state); } }, onSpeakingChanged: (ids) => {
          if (!cancelled) {
            // 音量回调每 200ms 都会带新数组进来：内容没变时返回原引用，避免无意义的重渲染累积触发 Maximum update depth
            setSpeaking((previous) => {
              const next = ids.map((id) => id === "0" ? String(user.id) : id).sort();
              return sameUidList(previous, next) ? previous : next;
            });
          }
        } } });
        if (!rtcJoined || !valid() || !useVoiceRoomSessionStore.getState().completeRoomJoin(session)) {
          throw new Error("语音频道连接失败");
        }
        setVoiceConnection("connected");
        // 切房进入新房间：清掉上一房间的消息/麦位/在房等，避免旧数据串房，等待新房间数据刷新
        setMessages([]);
        setMic(null);
        setMembers([]);
        setOrders([]);
        setOnlineCount(null);
        setSpeaking([]);
        setPasswordBlockedRoom(null);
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
          setError(cause instanceof Error ? cause.message : "进入频道失败");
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
        if (current.roomName === updated.roomName && current.notice === updated.notice && current.accessType === updated.accessType && current.backgroundUrl === updated.backgroundUrl && current.micMode === updated.micMode && current.micCount === updated.micCount) {
          return current;
        }
        return { ...current, roomName: updated.roomName, notice: updated.notice, accessType: updated.accessType, backgroundUrl: updated.backgroundUrl, micMode: updated.micMode, micCount: updated.micCount };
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
    // 进房不拉云端历史（对齐 PC 端 CHANNEL 房跳过 fetchRoomMessages）；会话内重进
    // 同房从模块缓存整体恢复，首进/切到新缓存为空时只展示进房后的实时消息
    const cachedMessages = getCachedVoiceChatMessages(chatroomId);
    if (cachedMessages.length > 0) {
      setMessages(cachedMessages);
    }
    const roomVersion = currentRoomVersion;
    const accessToken = token;
    let refreshing = false;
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
      try {
        const [snapshot, memberSnapshot, roles, stats, roomPermissions] = await Promise.all([
          loadMic(),
          voiceRoomApi.getRoomMembers(roomId, roomVersion, accessToken).catch(() => null),
          fetchChannelMemberRoles(chatroomId).catch(() => null),
          clubId ? channelRoomApi.stats(clubId).catch(() => null) : Promise.resolve(null),
          channelRoomApi.permissions(roomId, accessToken).catch(() => null),
        ]);
        const roomMembers = Array.isArray(memberSnapshot?.members) ? memberSnapshot.members.filter((member) => member && typeof member === "object") : [];
        const ids = [...new Set([...roomMembers.map((member) => String(member.userId)), ...snapshot.seats.map((seat) => String(seat.userId))])];
        await useUserProfileStore.getState().hydrateProfiles(ids, accessToken);
        if (!active) {
          return false;
        }
        if (roles) {
          memberRolesRef.current = { chatroomId, roles };
        }
        const currentRoles = roles ?? (memberRolesRef.current?.chatroomId === chatroomId ? memberRolesRef.current.roles : {});
        const profiles = useUserProfileStore.getState().byId;
        setError("");
        const count = stats?.rooms.find((item) => String(item.roomId) === roomId && String(item.roomVersion) === String(roomVersion))?.onlineCount;
        if (count != null) {
          setOnlineCount(count);
        }
        // 拉取成功才覆盖：失败保留上次权限展示，由后续刷新重试
        if (roomPermissions) {
          setPermissions(roomPermissions);
        }
        setPermissionsReady(true);
        setMembers(ids.map((id) => {
          const member = roomMembers.find((item) => String(item.userId) === id);
          const role = currentRoles[id];
          return { userId: id, nickname: profiles[id]?.nickname || member?.nickname, headImage: profiles[id]?.headImage || member?.avatar, roleName: role?.name, roleCode: role?.code, roleWeight: role?.weight ?? 0 };
        }));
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
    const stopEntries = subscribeRongChatRoomEntries((id) => {
      if (id === chatroomId) {
        refresh();
        refreshRoomConfig();
      }
    });
    const stopMembers = subscribeVoiceChatMembers((id) => { if (id === chatroomId) { refresh(); } });
    const unsubscribe = subscribeVoiceChatMessages((targetId, message) => {
      if (targetId === chatroomId) {
        if (message.orderInviteId) {
          queryClient.invalidateQueries({ queryKey: ["room-order-invite", message.orderInviteId, user?.id] });
        }
        // localId 一并去重：自己发送的消息回执到达时替换掉本地回显，避免重复
        setMessages((items) => [...items.filter((item) => item.id !== message.id && item.id !== message.localId && !(message.orderInviteId && item.orderInviteId === message.orderInviteId)), { ...message, kind: "chat" as const }].slice(-500));
      }
    });
    return () => { active = false; messagesRoomRef.current = undefined; refreshMicRef.current = null; stopEntries(); stopMembers(); unsubscribe(); };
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
          if (item && item.inviteId != null && String(item.roomId) === String(room.id) && (String(item.creatorUserId) === String(user.id) || String(item.buyerUserId) === String(user.id))) {
            queryClient.setQueryData<ChannelOrderInvite>(["room-order-invite", String(item.inviteId), user.id], (previous) => !previous || Number(item.version ?? 0) >= Number(previous.version ?? 0) ? item : previous);
          }
        });
        // 轮询只同步订单面板与卡片状态（对齐 PC 端 useChannelRoomOrderSync：merge 进 store，
        // 不往公屏补历史卡片）；公屏订单卡片只来自实时消息与会话缓存恢复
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
          return [...byId.values()].filter((item) => String(item.creatorUserId) === String(user.id) || String(item.buyerUserId) === String(user.id)).slice(-300);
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

  // 麦克风开关（对齐 PC 端 useChannelMic.setMicOpen）：先记偏好并立即切本地 RTC 静音，
  // 在麦时若服务端席位闭麦状态与目标相悖，再发 MUTE 操作同步给全房；返回本地 RTC 是否切换成功
  const setMicOpen = useCallback(async (open: boolean) => {
    const seat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
    const previousOpen = seat ? !seat.muted : micOpenPreference;
    if (!open && muteVoiceRtc(true) !== 0) {
      return false;
    }
    setMicOpenPreference(open);
    if (seat && seat.muted === open) {
      const result = await operate({ type: "MUTE", micId: seat.micId, muted: !open });
      if (!result) {
        setMicOpenPreference(previousOpen);
        return false;
      }
    }
    return true;
  }, [mic, micOpenPreference, user?.id, operate]);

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
  useEffect(() => {
    if (!currentRoomId || !currentRoomVersion || !token || !user?.id || !mic) {
      return;
    }
    let cancelled = false;
    const session = useVoiceRoomSessionStore.getState().activeRoom;
    const isCurrent = () => {
      const active = useVoiceRoomSessionStore.getState().activeRoom;
      return !cancelled && active === session && active?.roomId === currentRoomId
        && active.roomVersion === currentRoomVersion && useAuthStore.getState().accessToken === token;
    };
    // 下麦或闭麦立即停止发送，等待网络期间不能继续发布。
    if (!selfMediaMicId || selfMediaMuted) {
      muteVoiceRtc(true);
    }
    async function syncMedia() {
      try {
        const access = await voiceRoomApi.getRtcToken(currentRoomId!, currentRoomVersion!, token!);
        if (!isCurrent()) {
          return;
        }
        const expectedRole = selfMediaMicId ? "BROADCASTER" : "AUDIENCE";
        const rtcToken = access.token || access.rtcToken;
        const channelName = access.channelName || access.rtcChannelName;
        if ((access.accessStatus && access.accessStatus !== "READY") || !rtcToken || !channelName || access.role !== expectedRole) {
          throw new Error("获取频道语音资格失败，请重试");
        }
        const result = renewVoiceRtcToken(channelName, rtcToken);
        if (result !== 0) {
          throw new Error(`更新语音凭证失败（${result}）`);
        }
        if (selfMediaMicId && !selfMediaMuted && muteVoiceRtc(false) !== 0) {
          throw new Error("开启语音发送失败，请重试");
        }
      } catch (cause) {
        if (isCurrent()) {
          muteVoiceRtc(true);
          console.warn("[channel] 同步语音资格失败", cause);
          showToast(cause instanceof Error ? cause.message : "同步语音资格失败，请重试");
        }
      }
    }
    syncMedia();
    return () => { cancelled = true; };
  }, [currentRoomId, currentRoomVersion, token, user?.id, Boolean(mic), selfMediaMicId, selfMediaMuted]);

  const leave = useCallback(async () => {
    if (!room || !token) {
      return;
    }
    const isCurrent = () => {
      const active = useVoiceRoomSessionStore.getState().activeRoom;
      return useAuthStore.getState().accessToken === token && active?.roomId === String(room.id) && active.roomVersion === String(room.roomVersion);
    };
    if (isCurrent()) {
      muteVoiceRtc(true);
    }
    await voiceRoomApi.leave(String(room.id), room.roomVersion, token);
    if (isCurrent()) {
      await Promise.allSettled([leaveVoiceRtc(), room.rongChatroomId ? leaveVoiceChatRoom(room.rongChatroomId) : Promise.resolve()]);
      if (isCurrent()) {
        useVoiceRoomSessionStore.getState().clearActiveRoom(String(room.id));
      }
    }
  }, [room, token]);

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
      // 服务端退房失败不阻断切房：本地连接必须清干净，残留的在房由进入流程重试退出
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
  }, [busy, clubId, channelId, room, token]);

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
    setMessages((items) => [...items, local].slice(-500));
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
    setMessages((items) => [...items, local].slice(-500));
    try {
      const imageUrl = await uploadChatImage(token, imageUri);
      await sendVoiceChatImage(room.rongChatroomId, imageUri, imageUrl, chatSender(user), local.id);
    } catch {
      await useAppConfirm.getState().confirm({ title: "发送失败", message: "图片发送失败，请稍后重试" });
    }
  }, [room, token, user]);

  // 麦克风开关状态（对齐 PC 端 micOpen）：在麦以席位闭麦状态为准，未在麦看开麦偏好
  const selfSeat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
  const micOpen = selfSeat ? !selfSeat.muted : micOpenPreference;
  return { room, mic, members, messages, orders, orderError, onlineCount, speaking, busy, voiceConnection, error, permissions, permissionsReady, operate, rejectAllMic, refreshMic, micOpen, setMicOpen, leave, switchRoom, sendMessage, sendImage, submitPassword: (value: string, blockedRoomId?: string) => { if (blockedRoomId) { setTargetRoomId(blockedRoomId); } setPassword(value); setRevision((number) => number + 1); }, retry: () => setRevision((value) => value + 1), targetRoomId, passwordBlockedRoom };
}

function joinedIdSafe(room: ChannelRoom, activeRoom: ActiveVoiceRoom | null) {
  return activeRoom?.roomId === String(room.id) && activeRoom.roomVersion === String(room.roomVersion);
}

/** 说话成员名单是否一致（Agora 回调按音量排序，顺序可能抖动，比较前先排序） */
function sameUidList(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
