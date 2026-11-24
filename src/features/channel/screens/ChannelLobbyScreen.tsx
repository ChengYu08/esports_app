import { fetchRoomGiftRecords, nextGiftPage, type RoomGiftOrder, type RoomGiftRecipient } from "@/features/gift/gift.api";
import { useRoomGifts } from "@/features/gift/use-room-gifts";
import { useAuthStore } from "@esports/auth";
import { ChevronRight16Regular, Dismiss24Regular, Gift20Regular } from "@fluentui/react-native-icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { PrivateGiftSheetHandle } from "@/features/gift/components/PrivateGiftSheet";
import { RoomGiftPlayback, measureGiftPoint, type RoomGiftPlaybackEntry } from "@/features/gift/components/RoomGiftPlayback";
import { PRIVATE_GIFT_MOCK_ENABLED, useGiftMockStore } from "@/features/gift/gift.mock";
import { fetchClubDetail } from "@/features/home/api/home.api";
import { subscribeRongCommands } from "@/features/message/rongcloud-im";
import { ensureRecordingPermission } from "@/features/voice-room/voice-room-permission";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";
import { formatServerDateTime } from "@/shared/time/server-date";
import { RoomCommentPanel } from "@/shared/ui/RoomCommentPanel";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showSuccessToast, showToast } from "@/shared/ui/app-toast";
import { channelRoomApi, type ChannelRoom } from "../api/channel.api";
import { getChannelGiftFeedback, type ChannelGiftNotice } from "../channel-gift-feedback";
import { buildChannelRoomInviteLink } from "../channel-invite";
import { ROLE_TAG_COLORS } from "../channel-member-roles";
import { parseChannelPasswordRejection, type ChannelPasswordRejection } from "../channel-password";
import { ChannelMicOfferDialog } from "../components/ChannelMicOfferDialog";
import { ChannelGiftFeedEffects, ChannelGiftNoticeCard } from "../components/ChannelGiftFeed";
import { ChannelGiftPanel } from "../components/ChannelGiftPanel";
import { ChannelMoveInviteDialog } from "../components/ChannelMoveInviteDialog";
import { ChannelQueueSheet } from "../components/ChannelQueueSheet";
import { ChannelRoomListSheet } from "../components/ChannelRoomListSheet";
import { ChannelRoomPasswordDialog } from "../components/ChannelRoomPasswordDialog";
import { ChannelSeats } from "../components/ChannelSeats";
import { ChannelVoiceSettingsSheet } from "../components/ChannelVoiceSettingsSheet";
import { MemberMoveSheet, type MemberMoveTarget } from "../components/MemberMoveSheet";
import { MemberProfileCard, type MemberProfileCardMember } from "../components/MemberProfileCard";
import { MicManagementSheet } from "../components/MicManagementSheet";
import { MicOnIcon, MicToggleIcon } from "../components/MicToggleIcon";
import { MoreMenuIcon } from "../components/MoreMenuIcon";
import { MinimizeIcon, ShareCircleIcon } from "../components/NavbarIcons";
import { RoomMemberListSheet } from "../components/RoomMemberListSheet";
import { RoomOrderNoticeCard, RoomOrderPublicNotice } from "../components/RoomOrderNoticeCard";
import { useChannelMoveInvite } from "../hooks/use-channel-move-invite";
import { useChannelLobby } from "../use-channel-lobby";

// 胶囊/导航图标：设计稿切图（排队中与连麦管理共用麦克风图标，房间列表两个变体同图标已去重）
const dispatchIcon = require("../../../../assets/svgs/channel/capsule-dispatch.svg");
const micCapsuleIcon = require("../../../../assets/svgs/channel/capsule-queue.svg");
const roomListIcon = require("../../../../assets/svgs/channel/capsule-room-list.svg");
const navSettingsIcon = require("../../../../assets/svgs/channel/nav-settings.svg");
const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const emptyGiftOrders: RoomGiftOrder[] = [];
type ChannelFeedItem = VoiceRoomMessage | { id: string; sentAt: number; giftNotice: ChannelGiftNotice };

/** 底部胶囊按钮（设计稿 3308:141752：16 图标 + 12 Medium 白色文案，白 30% 描边圆角） */
function LobbyCapsule({ icon, label, accessibilityLabel, onPress }: { icon: number; label: string; accessibilityLabel: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.capsule}>
      <Image source={icon} style={styles.capsuleIcon} contentFit="contain" />
      <Text style={styles.capsuleText}>{label}</Text>
    </Pressable>
  );
}

export default function ChannelLobbyScreen() {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { clubId, channelId, roomId } = useLocalSearchParams<{ clubId?: string; channelId?: string; roomId?: string }>();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.accessToken);
  // 顶部联盟圆形图标：复用俱乐部公开详情接口的 logoUrl
  const clubQuery = useQuery({
    queryKey: ["club", "detail", clubId],
    queryFn: ({ signal }) => fetchClubDetail(String(clubId), signal),
    enabled: Boolean(clubId),
  });
  const { room, mic, members, messages, orders, orderError, onlineCount, speaking, busy, error, permissions, operate, rejectAllMic, refreshMic, micOpen, setMicOpen, leave, switchRoom, sendMessage, sendImage, submitPassword, retry, targetRoomId, passwordBlockedRoom } = useChannelLobby(clubId, channelId, roomId);
  const [tab, setTab] = useState<"chat" | "orders" | "gifts">("chat");
  const [membersSheetVisible, setMembersSheetVisible] = useState(false);
  // 房间列表弹层：底部「房间列表」胶囊拉起，支持分组折叠浏览与切房
  const [roomListVisible, setRoomListVisible] = useState(false);
  // 连麦管理弹层：管理角色（会长/语聊接待）点底部「连麦管理」胶囊拉起，承载麦序审批
  const [micManageVisible, setMicManageVisible] = useState(false);
  // 麦序排队列表弹层：排队中的用户点底部「排队中」胶囊拉起，仅展示名单
  const [queueSheetVisible, setQueueSheetVisible] = useState(false);
  // 点了房间列表里的普通房：列表收场后弹确认框，确认后才切房
  const [pendingRoom, setPendingRoom] = useState<ChannelRoom | null>(null);
  // 点了房间列表里的密码房：列表收场后弹输密框，密码校验通过才切房（3308-140560/140567/140574）
  const [passwordRoom, setPasswordRoom] = useState<ChannelRoom | null>(null);
  const [passwordDialogVisible, setPasswordDialogVisible] = useState(false);
  // 进房密码拦截（初始进入/切房被服务端密码拦下）：自动弹输密框，取消后由中央「输入密码」入口重新拉起（3231-122113）
  const [entryPasswordVisible, setEntryPasswordVisible] = useState(false);
  // 输密框取消竞态防护：校验请求在途中被取消时，用 ref 判定结果是否还有效
  const passwordRoomRef = useRef<ChannelRoom | null>(null);
  // 底部聊天面板：与语聊房一致，点击「聊聊」拉起；草稿由屏幕层持有，键盘收起面板卸载后不丢失
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  // 语音设置面板：底部「更多」按钮拉起（音量/设备/降噪）
  const [voiceSettingsVisible, setVoiceSettingsVisible] = useState(false);
  // 成员信息卡：点击麦位头像/消息头像/发单通知弹居中弹窗
  const [profileMember, setProfileMember] = useState<MemberProfileCardMember | null>(null);
  // 在房人员弹层点了某成员：弹层收场后再弹成员信息卡（iOS 无法叠加两个原生 Modal）
  const [pendingMember, setPendingMember] = useState<MemberProfileCardMember | null>(null);
  // 移动人员弹层（成员卡「移动」入口）：成员卡收场后再挂，目标成员由 pendingMoveTarget 承接
  const [moveTarget, setMoveTarget] = useState<MemberMoveTarget | null>(null);
  const [pendingMoveTarget, setPendingMoveTarget] = useState<MemberMoveTarget | null>(null);
  // 被移动成员视角：订阅 CHANNEL_ROOM_MOVE_INVITATION 命令，本人邀请弹确认框，同意后带令牌切入目标房
  const { invite: moveInvite, busy: moveInviteBusy, accept: acceptMoveInvite, reject: rejectMoveInvite } = useChannelMoveInvite({ room, switchRoom });
  // 发起方（管理员）视角：移动邀请结果回执提示（对齐 PC 端 CHANNEL_ROOM_MOVE_INVITATION_RESULT 文案）
  const selfUserId = user?.id;
  useEffect(() => {
    if (!selfUserId) {
      return;
    }
    const unsubscribe = subscribeRongCommands((command) => {
      if (command.name !== "CHANNEL_ROOM_MOVE_INVITATION_RESULT") {
        return;
      }
      const move = command.data.move;
      if (!move || typeof move !== "object" || Array.isArray(move)) {
        return;
      }
      const data = move as Record<string, unknown>;
      if (String(data.operatorUserId) !== String(selfUserId)) {
        return;
      }
      if (command.data.success === true) {
        showToast("成员已实际进入目标房间");
      } else {
        showToast("成员移动未完成，请刷新成员后重试");
      }
    });
    return unsubscribe;
  }, [selfUserId]);
  // 进房密码拦截联动：进入流程以密码错误告终时自动弹输密框；进入流程重新拉起（busy）或进房成功（room）时收起。
  // 用户手动关闭后 error 不变不会再次自动弹出，由中央「输入密码」入口重新拉起
  useEffect(() => {
    if (busy || room) {
      setEntryPasswordVisible(false);
      return;
    }
    if (error.includes("密码")) {
      setEntryPasswordVisible(true);
    }
  }, [busy, room, error]);
  const listRef = useRef<FlatList<ChannelFeedItem>>(null);
  const nearBottom = useRef(true);
  const giftRoomKey = room && user?.id && token ? `channel:${room.id}:${room.roomVersion}` : "";
  const [giftScope, setGiftScope] = useState(giftRoomKey);
  const [giftPanel, setGiftPanel] = useState<{ recipient?: RoomGiftRecipient; onMic: boolean } | null>(null);
  const [pendingGiftMember, setPendingGiftMember] = useState<MemberProfileCardMember | null>(null);
  const [giftPlayback, setGiftPlayback] = useState<RoomGiftPlaybackEntry[]>([]);
  const giftPanelRef = useRef<PrivateGiftSheetHandle>(null);
  const giftOriginRef = useRef<View>(null);
  const giftButtonRef = useRef<View>(null);
  const giftSeats = useRef(new Map<string, View>());
  const mockRoomGiftOrders = useGiftMockStore((state) => state.roomOrders[giftRoomKey] ?? emptyGiftOrders);
  const roomMembers = useMemo(() => new Map(members.map((member) => [String(member.userId), member])), [members]);
  const micGiftRecipients = useMemo(() => [...(mic?.seats ?? [])]
    .sort((left, right) => left.seatNo - right.seatNo)
    .filter(({ userId }) => userId && String(userId) !== String(selfUserId))
    .map(({ userId }) => {
      const member = roomMembers.get(String(userId));
      return { userId: String(userId), nickname: member?.nickname || `用户${userId}`, avatar: member?.headImage };
    }), [mic?.seats, roomMembers, selfUserId]);
  const roomMemberIds = useMemo(() => new Set(roomMembers.keys()), [roomMembers]);
  const micGiftRecipientIds = useMemo(() => new Set(micGiftRecipients.map(({ userId }) => userId)), [micGiftRecipients]);
  const giftPanelVisible = Boolean(giftRoomKey && giftPanel);
  if (giftScope !== giftRoomKey) {
    setGiftScope(giftRoomKey);
    setGiftPanel(null);
    setPendingGiftMember(null);
    setGiftPlayback([]);
    if (tab === "gifts") {
      setTab("chat");
    }
  }

  const registerGiftSeat = useCallback((userId: string, view: View | null) => {
    if (view) {
      giftSeats.current.set(userId, view);
    } else {
      giftSeats.current.delete(userId);
    }
  }, []);
  const getGiftSeat = useCallback((userId: string) => giftSeats.current.get(userId), []);
  const finishGiftPlayback = useCallback((id: string) => {
    setGiftPlayback((queue) => queue.filter(({ order }) => order.id !== id));
  }, []);
  const handleGiftSent = useCallback((order: RoomGiftOrder) => {
    const origin = measureGiftPoint(giftOriginRef.current);
    setGiftPlayback((queue) => queue.some((entry) => entry.order.id === order.id) ? queue : [...queue, { order, origin }]);
  }, []);
  const roomGifts = useRoomGifts(PRIVATE_GIFT_MOCK_ENABLED ? "" : giftRoomKey, room?.rongChatroomId, handleGiftSent);
  const roomGiftOrders = PRIVATE_GIFT_MOCK_ENABLED ? mockRoomGiftOrders : roomGifts.orders;
  const giftFeedback = useMemo(() => getChannelGiftFeedback(roomGiftOrders), [roomGiftOrders]);
  const chatFeed = useMemo<ChannelFeedItem[]>(() => {
    if (!giftFeedback.notices.length) {
      return messages;
    }
    return [...messages, ...giftFeedback.notices.map((giftNotice) => ({ id: `gift:${giftNotice.id}`, sentAt: giftNotice.sentAt, giftNotice }))]
      .sort((left, right) => left.sentAt - right.sentAt);
  }, [giftFeedback.notices, messages]);
  const giftRecords = useInfiniteQuery({
    queryKey: ["gift", "room-records", room?.id == null ? undefined : String(room.id), token],
    queryFn: ({ pageParam, signal }) => fetchRoomGiftRecords(token!, String(room!.id), pageParam, signal),
    getNextPageParam: nextGiftPage,
    initialPageParam: 1,
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && Boolean(giftRoomKey && isFocused && tab === "gifts"),
  });
  const giftRecordNotices = useMemo(() => PRIVATE_GIFT_MOCK_ENABLED
    ? giftFeedback.notices
    : giftRecords.data?.pages.flatMap((page) => page.records ?? []) ?? [],
  [giftFeedback.notices, giftRecords.data]);
  function loadMoreGiftRecords() {
    if (giftRecords.hasNextPage && !giftRecords.isFetching) {
      giftRecords.fetchNextPage();
    }
  }
  const closeGiftPanel = useCallback(() => setGiftPanel(null), []);
  const dismissGiftOptions = useCallback(() => giftPanelRef.current?.dismiss(), []);
  const openGiftRecharge = useCallback(() => router.push({ pathname: "/star-recharge", params: PRIVATE_GIFT_MOCK_ENABLED ? { giftMock: "1" } : {} }), []);
  function openGiftPanel(member?: MemberProfileCardMember) {
    if (!giftRoomKey) {
      return;
    }
    const onMic = Boolean(member && micGiftRecipientIds.has(member.userId));
    if (member && !onMic && !roomMembers.has(member.userId)) {
      showToast("成员已离房，请重新选择赠送对象");
      return;
    }
    const original = member && roomMembers.get(member.userId);
    Keyboard.dismiss();
    setCommentOpen(false);
    setGiftPanel({ onMic, recipient: member ? {
      userId: member.userId,
      nickname: original?.nickname || member.nickname || `用户${member.userId}`,
      avatar: original?.headImage || member.avatar,
    } : undefined });
  }
  const queueEntry = mic?.queue.find((item) => String(item.userId) === String(user?.id));
  // 排队上麦确认 offer（麦序模式管理员同意后服务端把本人排队条目置为 WAIT_CONFIRM，带 offerId 与截止时间）：
  // 资格与超时顺延推进由服务端决定，弹窗只承载交互；已过截止的 offer 不再弹（对齐 PC 端 useChannelMicOffer）
  const micOfferEntry = mic?.queue.find((item) => String(item.userId) === String(user?.id) && item.state === "WAIT_CONFIRM" && item.offerId != null && item.offerExpiresAt != null && item.offerExpiresAt > Date.now()) ?? null;
  // 每个 offer 只自动弹一次：以 [房间, 版本, offerId] 为键，服务端重发（新 offerId）才再次弹
  const micOfferKey = micOfferEntry ? JSON.stringify([room?.id ?? "", room?.roomVersion ?? "", micOfferEntry.offerId]) : "";
  const [micOfferVisible, setMicOfferVisible] = useState(false);
  const shownMicOfferKeyRef = useRef("");
  useEffect(() => {
    if (!micOfferKey) {
      // offer 消失（确认/拒绝/超时顺延/切房）即收起弹窗
      setMicOfferVisible(false);
      return;
    }
    if (shownMicOfferKeyRef.current === micOfferKey) {
      return;
    }
    shownMicOfferKeyRef.current = micOfferKey;
    setMicOfferVisible(true);
  }, [micOfferKey]);
  // 倒计时走完先收弹窗（对齐 PC 端 deadline 定时器 +50ms）：顺延由服务端推进，队列刷新后同一 offer 不会复现
  useEffect(() => {
    if (!micOfferVisible || micOfferEntry == null) {
      return;
    }
    const timer = setTimeout(() => {
      setMicOfferVisible(false);
    }, Math.max(0, (micOfferEntry.offerExpiresAt ?? 0) - Date.now() + 50));
    return () => clearTimeout(timer);
  }, [micOfferVisible, micOfferEntry]);
  // 管理角色（会长/语聊接待）：后端实时权限口径，与成员卡管理视角一致
  const isAdminRole = Boolean(permissions?.canManageRoom);
  // 麦位审批权限（会长/语聊接待）：连麦管理入口与弹窗内审批开关同口径（对齐 PC 端 canApproveMic）
  const canApproveMic = Boolean(permissions?.canApproveMic);
  // 排队人数：对齐 PC 端 currentQueueCount，取当前麦序队列整体长度
  const queueCount = mic?.queue.length ?? 0;
  const noticeMessages = messages.filter((message) => Boolean(message.orderInviteId));
  const noticeIds = new Set(noticeMessages.map((message) => message.orderInviteId));
  for (const invite of orders) {
    if (!noticeIds.has(String(invite.inviteId))) {
      noticeMessages.push({ id: `room-order-restored:${invite.inviteId}`, orderInviteId: String(invite.inviteId), nickname: invite.creatorNickname, avatar: invite.creatorAvatar || undefined, text: "代客下单邀请", sentAt: 0 });
    }
  }

  const close = useCallback(async () => {
    try {
      await leave();
      router.back();
    } catch (cause) {
      Alert.alert("退出失败", cause instanceof Error ? cause.message : "请稍后重试");
    }
  }, [leave]);
  // 退出房间前二次确认：右上角关闭按钮容易误触，确认后才真正离开
  const requestClose = useCallback(async () => {
    const confirmed = await useAppConfirm.getState().confirm({
      title: "退出房间",
      message: "确定要退出当前语聊房吗？",
      messageAlign: "center",
      confirmText: "退出",
      cancelText: "取消",
    });
    if (confirmed) {
      close();
    }
  }, [close]);
  // 成员卡被重新拉起时丢弃待挂载的移动弹层目标：防止退场回调误开旧弹窗
  useEffect(() => {
    if (profileMember && pendingMoveTarget) {
      setPendingMoveTarget(null);
    }
  }, [profileMember, pendingMoveTarget]);
  // 最小化：与语聊房同交互——退栈回上一页，音频/IM 会话由全局 session 保持，
  // 悬浮胶囊 ChannelMiniBar 承接返回与退出
  const minimize = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  }, []);
  // 关闭聊天面板：面板内部随键盘收起自行回调，这里只负责状态复位。
  // useCallback 固定引用，避免面板键盘监听 effect 随父级渲染反复解绑重挂；
  // 须声明在返回键监听 effect 之前（编译期静态检查不允许先引用后声明）
  const closeComment = useCallback(() => {
    setCommentOpen(false);
  }, []);
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (commentOpen) {
        // 聊天面板展开时返回键先收面板，不能退出房间。本屏监听每次渲染重挂、
        // 恒排在 RN 返回键分发栈顶，面板自身的返回拦截到不了，必须在这里代为处理
        Keyboard.dismiss();
        closeComment();
        return true;
      }
      if (giftPanelVisible) {
        dismissGiftOptions();
        return true;
      }
      close();
      return true;
    });
    return () => listener.remove();
  }, [commentOpen, closeComment, close, dismissGiftOptions, giftPanelVisible]));
  useFocusEffect(useCallback(() => () => setGiftPlayback([]), []));
  const pressSeat = useCallback((seatNo: number) => {
    operate({ type: "UP", seatNo });
  }, [operate]);
  // 点面板外部：先收键盘（触发面板内部键盘事件联动），再确定性关闭
  function dismissCommentFromOutside() {
    Keyboard.dismiss();
    closeComment();
  }

  // 麦克风开关（对齐 PC 端 ChannelAudioPanel.toggleMic）：开麦前先过权限流程，
  // 切换由大厅 setMicOpen 完成（本地 RTC + 在麦时服务端 MUTE 同步），并提示结果
  async function handleToggleMic() {
    const next = !micOpen;
    if (next) {
      const granted = await ensureRecordingPermission();
      if (!granted) {
        return;
      }
    }
    const switched = await setMicOpen(next);
    if (switched) {
      showToast(next ? "已开麦" : "已闭麦");
      return;
    }
    showToast("麦克风不可用，当前可以听到房间语音，请检查设备或权限");
  }

  // 点击房间列表里的房间（非当前房）：先收列表，普通房转确认框、密码房转输密框。
  // 会长/语聊接待进密码房后端免密（ChannelRoomAccessValidator.isManager，与 permissions.canManageRoom 同口径），
  // 故管理角色的密码房与普通房同走确认流程；若权限状态过期（中途被撤岗），后端仍会拦
  // 「请输入房间密码」，由进入流程的进房输密弹窗兜底
  function handleRoomPress(target: ChannelRoom) {
    setRoomListVisible(false);
    if (target.accessType === "PASSWORD" && !isAdminRole) {
      passwordRoomRef.current = target;
      setPasswordRoom(target);
      return;
    }
    setPendingRoom(target);
  }

  // 房间列表完全收场后挂下一个弹窗（iOS 无法叠加两个原生 Modal，必须等列表退场结束）
  function handleRoomListExited() {
    if (passwordRoom) {
      setPasswordDialogVisible(true);
      return;
    }
    if (pendingRoom) {
      confirmEnterRoom();
    }
  }

  // 在房人员弹层完全收场后弹成员信息卡（同房间列表的弹窗排队策略）
  function handleMembersSheetExited() {
    if (pendingMember) {
      setProfileMember(pendingMember);
      setPendingMember(null);
    }
  }

  // 成员卡点「移动」：先收成员卡，待其完全退场后再挂移动人员弹层（iOS 无法叠加两个原生 Modal）
  function handleMoveMember(target: MemberMoveTarget) {
    setProfileMember(null);
    setPendingMoveTarget(target);
  }

  // 成员信息卡完全收场后挂移动人员弹层
  function handleProfileCardExited() {
    if (pendingMoveTarget) {
      setMoveTarget(pendingMoveTarget);
      setPendingMoveTarget(null);
    }
    if (pendingGiftMember) {
      openGiftPanel(pendingGiftMember);
      setPendingGiftMember(null);
    }
  }

  // 普通房确认进入：确认后交给 switchRoom 切房
  async function confirmEnterRoom() {
    const target = pendingRoom;
    if (!target) {
      return;
    }
    const confirmed = await useAppConfirm.getState().confirm({
      title: "进入房间",
      message: `是否进入「${target.roomName || "该房间"}」？`,
      messageAlign: "center",
      confirmText: "进入",
      cancelText: "取消",
    });
    if (confirmed) {
      switchRoom(target);
    }
    setPendingRoom(null);
  }

  // 密码房输密框提交：preflight 校验密码，通过后带密码切房；失败返回结构化错误由弹窗内展示
  async function handleRoomPasswordSubmit(value: string): Promise<ChannelPasswordRejection | null> {
    const target = passwordRoom;
    if (!target || !token) {
      return null;
    }
    try {
      await channelRoomApi.preflight(String(target.id), randomUUID(), token, value);
    } catch (cause) {
      return parseChannelPasswordRejection(cause instanceof Error ? cause.message : "进入房间失败，请稍后重试");
    }
    // 校验请求在途中被取消（用户已关弹窗）：结果作废，不切房
    if (passwordRoomRef.current !== target) {
      return null;
    }
    passwordRoomRef.current = null;
    setPasswordDialogVisible(false);
    setPasswordRoom(null);
    switchRoom(target, value);
    return null;
  }

  // 进房输密弹窗提交：preflight 预检密码（错误/锁定在弹窗内结构化展示），通过后带密码定向重进。
  // 目标房优先取切房目标，兜底被密码拦下的候选房（俱乐部首页进大厅不带 roomId，进入流程逐个尝试时记录），
  // 再兜底路由由参数进入的房间（对齐 PC 端 enter(pendingRoom, password) 定向重进）
  async function handleEntryPasswordSubmit(value: string): Promise<ChannelPasswordRejection | null> {
    const entryRoomId = targetRoomId ?? passwordBlockedRoom?.id ?? roomId;
    if (!entryRoomId || !token) {
      return { kind: "wrong", message: "进入房间失败，请稍后重试" };
    }
    try {
      await channelRoomApi.preflight(String(entryRoomId), randomUUID(), token, value);
    } catch (cause) {
      return parseChannelPasswordRejection(cause instanceof Error ? cause.message : "进入房间失败，请稍后重试");
    }
    // 预检通过：锁定到该房间带密码重进，不再从头逐个尝试候选房
    submitPassword(value, String(entryRoomId));
    return null;
  }

  // 取消输密视为放弃进房：退出频道大厅回俱乐部首页。进房失败后流程已自行清理连接，无需 leave 退房
  function closeEntryPassword() {
    setEntryPasswordVisible(false);
    if (router.canGoBack()) {
      router.back();
      return;
    }
    // 深链冷启动无返回栈时兜底：有俱乐部 id 回俱乐部详情页，否则回首页 Tab
    if (clubId) {
      router.replace({ pathname: "/club/[id]", params: { id: clubId } });
      return;
    }
    router.replace("/(tabs)");
  }

  // 排队上麦确认：确认占预留席位上麦 / 拒绝退出排队顺延给下一位，均回传 entryId + offerId（对齐 PC 端 useChannelMicOffer）
  async function confirmMicOffer() {
    const offer = micOfferEntry;
    if (offer == null || offer.offerId == null) {
      return;
    }
    setMicOfferVisible(false);
    await operate({ type: "CONFIRM", entryId: offer.entryId, offerId: offer.offerId });
  }

  async function declineMicOffer() {
    const offer = micOfferEntry;
    if (offer == null || offer.offerId == null) {
      return;
    }
    setMicOfferVisible(false);
    await operate({ type: "DECLINE", entryId: offer.entryId, offerId: offer.offerId });
  }

  // 分享频道大厅：邀请链接与 PC 端完全一致，复制到剪贴板后可粘贴到浏览器进入大厅
  async function handleShareLobby() {
    const roomId = room?.id;
    if (!roomId || !clubId) {
      return;
    }
    try {
      await Clipboard.setStringAsync(buildChannelRoomInviteLink(String(clubId), String(roomId)));
      showSuccessToast("分享链接已复制，去发给好友吧");
    } catch {
      showToast("分享失败，请重试");
    }
  }

  function renderChatMessage(item: VoiceRoomMessage) {
    const member = roomMembers.get(String(item.userId));
    const roleColor = member?.roleCode ? ROLE_TAG_COLORS[member.roleCode] : undefined;
    const invite = item.orderInviteId ? orders.find((order) => String(order.inviteId) === item.orderInviteId) : undefined;
    const avatar = <Image source={item.avatar ? { uri: item.avatar } : defaultAvatar} style={styles.messageAvatar} />;
    return (
      <View style={styles.message}>
        {item.userId ? (
          <Pressable accessibilityLabel="查看用户信息" onPress={() => setProfileMember({ userId: String(item.userId), nickname: item.nickname, avatar: item.avatar })}>
            {avatar}
          </Pressable>
        ) : avatar}
        <View style={styles.messageBody}>
          <Text style={styles.messageName}>
            {member?.roleName && roleColor ? <Text style={[styles.messageRole, { color: roleColor.text, backgroundColor: roleColor.bg }]}>{` ${member.roleName} `}</Text> : null}
            {" "}{item.nickname || (item.userId ? `用户${item.userId}` : "房间消息")}
          </Text>
          <View style={styles.bubble}>
            {invite ? <RoomOrderNoticeCard invite={invite} /> : item.orderInviteId ? <RoomOrderPublicNotice summary={item.orderInviteSummary} /> : item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={styles.messageImage} contentFit="cover" />
            ) : <Text style={styles.messageText}>{item.text}</Text>}
          </View>
        </View>
      </View>
    );
  }

  const toolbarBottom = Math.max(insets.bottom, 12);

  return (
    <View style={styles.screen}>
      <Image source={room?.backgroundUrl && !room.backgroundUrl.startsWith("theme:") ? { uri: room.backgroundUrl } : require("../../../../assets/images/channel/lobby-background.png")} style={StyleSheet.absoluteFill} contentFit="fill" />
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <View style={styles.roomTitle}>
          <Image source={clubQuery.data?.logoUrl ? { uri: clubQuery.data.logoUrl } : require("../../../../assets/images/channel/club-icon.png")} style={styles.clubIcon} contentFit="cover" />
          <View style={styles.titleText}>
            <View style={styles.titleRow}><Text style={styles.title} numberOfLines={1}>{room?.roomName || "派单大厅"}</Text><Text style={styles.visibility}>{room?.accessType === "PASSWORD" ? "密码" : "公开"}</Text></View>
            <Pressable accessibilityLabel="查看在房人员" onPress={() => setMembersSheetVisible(true)} style={styles.subtitle}>
              <Text style={styles.subtitleText}>{mic?.micMode === "QUEUE" ? "麦序模式" : "自由模式"}</Text>
              <View style={styles.subtitleDivider} />
              <Text style={styles.subtitleText}>{onlineCount == null ? "--" : onlineCount} 人在房</Text>
              <ChevronRight16Regular color="rgba(255,255,255,0.6)" />
            </Pressable>
          </View>
        </View>
        <View style={styles.navActions}>
          {/* 分享：复制频道大厅邀请链接到剪贴板（对齐 PC 端分享逻辑），提示带成功标志 */}
          <Pressable accessibilityLabel="分享房间" onPress={handleShareLobby} style={styles.navButton}><ShareCircleIcon size={24} color="#fff" /></Pressable>
          {/* 设置：管理角色（会长/语聊接待）可见，交互后续接房间设置面板，先占位 */}
          {isAdminRole ? <Pressable accessibilityLabel="房间设置" onPress={() => { if (room?.id) { router.push({ pathname: "/club/channel-room-management", params: { roomId: String(room.id), onlineCount: String(onlineCount ?? 0) } }); } }} style={styles.navButton}><Image source={navSettingsIcon} style={styles.navIcon} contentFit="contain" /></Pressable> : null}
          {/* 最小化：收起为悬浮胶囊，音频会话保持 */}
          <Pressable accessibilityLabel="最小化房间" onPress={minimize} style={styles.navButton}><MinimizeIcon size={24} color="#fff" /></Pressable>
          <Pressable accessibilityLabel="退出房间" onPress={requestClose} style={styles.navButton}><Dismiss24Regular color="#fff" /></Pressable>
        </View>
      </View>
      {busy ? <View style={styles.center}><ActivityIndicator color="#fff" /><Text style={styles.centerText}>正在连接房间…</Text></View> : !room ? (
        // 密码房拦截：由进房输密弹窗自动弹出全屏承接（取消即退出大厅），背景不再渲染旧输密 UI；
        // 其余错误展示文案加重试
        error.includes("密码") ? null : (
          <View style={styles.center}>
            <Text style={styles.centerText}>{error || "房间加载失败"}</Text>
            <Pressable accessibilityLabel="重试进入房间" onPress={retry} hitSlop={{ top: 14, bottom: 14, left: 32, right: 32 }}>
              <Text style={styles.retry}>重试</Text>
            </Pressable>
          </View>
        )
      ) : (
        <>
          <ScrollView style={styles.seatsScroll} contentContainerStyle={styles.seatsContent}>
            {mic ? (
              <ChannelSeats
                state={mic}
                members={members}
                speaking={speaking}
                onSeatPress={pressSeat}
                onMemberPress={setProfileMember}
                onAvatarRef={giftRoomKey ? registerGiftSeat : undefined}
              />
            ) : error ? (
              <Pressable onPress={retry}><Text style={styles.retry}>麦位加载失败，点击重试</Text></Pressable>
            ) : <ActivityIndicator color="#fff" />}
          </ScrollView>
          <View style={styles.tabs}>
            {([{ id: "chat", label: "消息" }, { id: "orders", label: "发单通知" }, ...(giftRoomKey ? [{ id: "gifts", label: "送礼记录" } as const] : [])] as const).map(({ id, label }) => (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} style={styles.tab} onPress={() => setTab(id)}>
                <Text style={[styles.tabText, tab === id && styles.selected]}>{label}</Text>
                {tab === id ? <View style={styles.underline} /> : null}
              </Pressable>
            ))}
          </View>
          <View style={styles.feed}>
            {tab === "chat" ? (
              <FlatList
                ref={listRef}
                onScroll={(event) => {
                  const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
                  nearBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 80;
                }}
                onContentSizeChange={() => {
                  if (nearBottom.current) {
                    listRef.current?.scrollToEnd({ animated: false });
                  }
                }}
                style={styles.messages}
                data={chatFeed}
                keyExtractor={(item) => item.id}
                ListHeaderComponent={<><View style={styles.notice}><Text style={styles.noticeTitle}>系统消息</Text><Text style={styles.messageText}>遵守法律法规，做文明网友！</Text></View>{room.notice ? <View style={styles.notice}><Text style={styles.noticeTitle}>房间公告</Text><Text style={styles.messageText}>{room.notice}</Text></View> : null}</>}
                renderItem={({ item }) => {
                  if ("giftNotice" in item) {
                    return <View style={styles.giftFeedRow}><ChannelGiftNoticeCard notice={item.giftNotice} /></View>;
                  }
                  return renderChatMessage(item);
                }}
              />
            ) : tab === "gifts" ? (
              <FlatList
                style={styles.messages}
                data={giftRecordNotices}
                onEndReached={loadMoreGiftRecords}
                onRefresh={PRIVATE_GIFT_MOCK_ENABLED ? undefined : () => giftRecords.refetch()}
                refreshing={giftRecords.isRefetching}
                keyExtractor={(item) => item.id}
                ListEmptyComponent={<Text style={styles.empty}>{giftRecords.isError ? "送礼记录加载失败，下拉重试" : giftRecords.isLoading ? "加载中…" : "暂无送礼记录"}</Text>}
                renderItem={({ item }) => (
                  <View style={styles.giftFeedRow}>
                    <Text style={styles.giftRecordTime}>{formatServerDateTime(item.sentAt)}</Text>
                    <ChannelGiftNoticeCard notice={item} />
                  </View>
                )}
              />
            ) : <FlatList style={styles.messages} data={noticeMessages} keyExtractor={(item) => item.id} ListEmptyComponent={<Text style={styles.empty}>暂无发单通知</Text>} renderItem={({ item }) => { const invite = orders.find((order) => String(order.inviteId) === item.orderInviteId); return <View style={styles.notice}><View style={styles.noticeSender}><Image source={invite?.creatorAvatar || item.avatar ? { uri: invite?.creatorAvatar || item.avatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.noticeSenderAvatar} /><Text style={styles.noticeSenderName} numberOfLines={1}>{invite?.creatorNickname || item.nickname || "接待"}</Text></View>{invite ? <RoomOrderNoticeCard invite={invite} /> : <RoomOrderPublicNotice summary={item.orderInviteSummary} />}</View>; }} />}
            {giftRoomKey && isFocused ? (
              <ChannelGiftFeedEffects
                key={giftRoomKey}
                bubbles={giftFeedback.bubbles}
                combos={giftFeedback.combos}
                latestGiftAt={roomGiftOrders.at(-1)?.sentAt ?? 0}
              />
            ) : null}
          </View>
          {error || (tab === "orders" && orderError) ? <Text style={styles.error}>{error || orderError}</Text> : null}
          <View style={styles.capsules}>
            {isAdminRole ? (
              <LobbyCapsule icon={dispatchIcon} label="代客派单" accessibilityLabel="代客派单" onPress={() => router.push({ pathname: "/club/channel-dispatch", params: { roomId: String(room.id) } })} />
            ) : null}
            {/* 连麦管理：有审批权限的角色（会长/语聊接待）可见可拉起审批面板，人数为当前排队长度 */}
            {canApproveMic ? (
              <LobbyCapsule icon={micCapsuleIcon} label={`连麦管理 ${queueCount}`} accessibilityLabel="连麦管理" onPress={() => setMicManageVisible(true)} />
            ) : mic?.micMode === "QUEUE" && queueEntry ? (
              // 排队中：对齐 PC 端 queueVisible——麦序模式且本人在队列才展示，人数为队列整体长度；点按拉起排队列表
              <LobbyCapsule icon={micCapsuleIcon} label={`排队中 ${queueCount}`} accessibilityLabel="排队中" onPress={() => setQueueSheetVisible(true)} />
            ) : null}
            <LobbyCapsule icon={roomListIcon} label="房间列表" accessibilityLabel="打开房间列表" onPress={() => setRoomListVisible(true)} />
          </View>
          {/* 聊天面板展开时覆盖其余区域的点击捕获层：点外部收起键盘并关闭面板（与语聊房一致） */}
          {commentOpen ? <Pressable accessibilityLabel="关闭聊天面板" style={styles.commentBackdrop} onPress={dismissCommentFromOutside} /> : null}
          {giftPanelVisible && giftPanel && token && user ? (
            <>
              <Pressable accessibilityLabel="收起频道礼物面板" style={styles.commentBackdrop} onPress={dismissGiftOptions} />
              <ChannelGiftPanel
                key={giftRoomKey}
                ref={giftPanelRef}
                giftOriginRef={giftOriginRef}
                roomId={String(room.id)}
                roomKey={giftRoomKey}
                sender={{ userId: String(user.id), nickname: user.nickname || "我", avatar: user.headImage }}
                micRecipients={micGiftRecipients}
                memberIds={roomMemberIds}
                initialRecipient={giftPanel.recipient}
                initialRecipientOnMic={giftPanel.onMic}
                active={isFocused && !voiceSettingsVisible && !micOfferVisible}
                token={token}
                onClose={closeGiftPanel}
                onRecharge={openGiftRecharge}
                onSent={PRIVATE_GIFT_MOCK_ENABLED ? handleGiftSent : roomGifts.acceptGift}
              />
            </>
          ) : null}
          {commentOpen ? (
            <RoomCommentPanel
              bottomInset={insets.bottom}
              draft={commentDraft}
              onDraftChange={setCommentDraft}
              onSendText={sendMessage}
              onSendImage={sendImage}
              onClose={closeComment}
            />
          ) : (
            <View style={[styles.toolbar, { paddingBottom: toolbarBottom }]}>
              <Pressable accessibilityLabel="打开聊天输入" style={styles.composer} onPress={() => {
                closeGiftPanel();
                setCommentOpen(true);
              }}><Text style={styles.composerText}>聊聊</Text></Pressable>
              <Pressable
                ref={giftButtonRef}
                collapsable={false}
                accessibilityRole="button"
                accessibilityLabel="打开频道礼物面板"
                accessibilityState={{ expanded: giftPanelVisible, disabled: !giftRoomKey }}
                disabled={!giftRoomKey}
                onPress={giftPanelVisible ? dismissGiftOptions : () => openGiftPanel()}
                style={[styles.tool, giftPanelVisible && styles.activeGiftTool]}
              >
                <Gift20Regular color={giftRoomKey ? "#FE1F4C" : "#fff"} />
              </Pressable>
              {/* 麦克风开关：开麦红显（对齐 PC 端 active 配色），闭麦为带斜杠灰白图标 */}
            <Pressable accessibilityLabel={micOpen ? "关闭麦克风" : "打开麦克风"} style={styles.tool} onPress={handleToggleMic}>{micOpen ? <MicOnIcon size={20} /> : <MicToggleIcon size={20} color="#fff" />}</Pressable><Pressable accessibilityLabel="更多设置" style={styles.tool} onPress={() => setVoiceSettingsVisible(true)}><MoreMenuIcon size={20} color="#fff" /></Pressable>
              <Pressable style={styles.up} onPress={() => {
                const seat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
                if (seat) { operate({ type: "DOWN", micId: seat.micId }); }
                else if (queueEntry?.state === "WAIT_CONFIRM") { operate({ type: "CONFIRM", entryId: queueEntry.entryId, offerId: queueEntry.offerId }); }
                else if (queueEntry) { operate({ type: "CANCEL", entryId: queueEntry.entryId }); }
                else { operate({ type: "UP" }); }
              }}><Text style={styles.upText}>{mic?.seats.some((item) => String(item.userId) === String(user?.id)) ? "下麦" : queueEntry?.state === "WAIT_CONFIRM" ? "确认上麦" : queueEntry ? "退出排麦" : "上麦"}</Text></Pressable>
            </View>
          )}
          <RoomMemberListSheet
            visible={membersSheetVisible}
            roomId={room?.id ? String(room.id) : undefined}
            onlineCount={onlineCount}
            members={members}
            onMemberPress={(member) => {
              setMembersSheetVisible(false);
              setPendingMember({ userId: member.userId, nickname: member.nickname, avatar: member.headImage });
            }}
            onExited={handleMembersSheetExited}
            onClose={() => setMembersSheetVisible(false)}
          />
          <ChannelVoiceSettingsSheet visible={voiceSettingsVisible} onClose={() => setVoiceSettingsVisible(false)} />
          {giftRoomKey && isFocused ? (
            <RoomGiftPlayback
              entries={giftPlayback}
              preload={giftPanelVisible}
              scene="channel-room"
              viewport={{ top: insets.top + 44, bottom: toolbarBottom + 48 }}
              senderId={String(selfUserId)}
              getSeat={getGiftSeat}
              micRecipientIds={micGiftRecipientIds}
              giftButtonRef={giftButtonRef}
              panelVisible={giftPanelVisible}
              onFinished={finishGiftPlayback}
            />
          ) : null}
        </>
      )}
      <MemberProfileCard
        member={profileMember}
        clubId={clubId}
        roomId={room?.id ? String(room.id) : undefined}
        roomVersion={room?.roomVersion}
        permissions={permissions}
        micState={mic}
        operate={operate}
        onMove={handleMoveMember}
        onSendGift={giftRoomKey ? (member) => {
          setPendingGiftMember(member);
          setProfileMember(null);
        } : undefined}
        onExited={handleProfileCardExited}
        onClose={() => setProfileMember(null)}
      />
      {/* 移动人员弹层挂在根节点：房间对象切房过程中会短暂置空，挂在内层分支会随分支卸载丢弹层状态 */}
      <MemberMoveSheet
        visible={Boolean(moveTarget)}
        clubId={clubId}
        room={room ?? null}
        member={moveTarget}
        onClose={() => setMoveTarget(null)}
      />
      {/* 房间列表挂在根节点：切房过程中 room 会短暂置空，挂在内层分支会随分支卸载丢弹层状态 */}
      <ChannelRoomListSheet
        visible={roomListVisible}
        clubId={clubId}
        currentRoomId={room?.id ? String(room.id) : undefined}
        onEnterRoom={handleRoomPress}
        onClose={() => setRoomListVisible(false)}
        onExited={handleRoomListExited}
      />
      {/* 密码房输密弹窗挂在根节点：校验通过后带密码切房，密码错误/锁定在弹窗内展示（3231-122113 常态/140567/140574） */}
      <ChannelRoomPasswordDialog
        visible={passwordDialogVisible}
        onSubmit={handleRoomPasswordSubmit}
        onClose={() => {
          passwordRoomRef.current = null;
          setPasswordDialogVisible(false);
          setPasswordRoom(null);
        }}
      />
      {/* 进房密码拦截输密弹窗：初始进入/切房被服务端密码拦下时自动弹出，预检通过后带密码重进（3231-122113） */}
      <ChannelRoomPasswordDialog visible={entryPasswordVisible} onSubmit={handleEntryPasswordSubmit} onClose={closeEntryPassword} />
      {/* 被移动成员确认弹窗挂在根节点：同意后带令牌切入目标房，拒绝原地不动（3329-22881） */}
      <ChannelMoveInviteDialog invite={moveInvite} busy={moveInviteBusy} onAccept={acceptMoveInvite} onReject={rejectMoveInvite} />
      {/* 排队上麦确认弹窗挂在根节点：管理员同意后自动弹出，确认占位上麦、拒绝顺延退出（3231-121160） */}
      <ChannelMicOfferDialog visible={micOfferVisible} expiresAt={micOfferEntry?.offerExpiresAt ?? null} onConfirm={confirmMicOffer} onDecline={declineMicOffer} />
      {/* 连麦管理弹层挂在根节点：切房过程中 room/mic 会短暂置空，挂在内层分支会随分支卸载丢弹层状态 */}
      <MicManagementSheet
        visible={micManageVisible}
        mic={mic}
        members={members}
        canApprove={Boolean(permissions?.canApproveMic)}
        operate={operate}
        rejectAllMic={rejectAllMic}
        refreshMic={refreshMic}
        onClose={() => setMicManageVisible(false)}
      />
      {/* 麦序排队列表弹层挂在根节点：非管理角色查看排队名单，本人所在行高亮 */}
      <ChannelQueueSheet
        visible={queueSheetVisible}
        mic={mic}
        members={members}
        selfUserId={selfUserId}
        refreshMic={refreshMic}
        onClose={() => setQueueSheetVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#1D080C" },
  header: { height: undefined, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 44 },
  roomTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 }, clubIcon: { width: 36, height: 36, borderRadius: 18 }, titleText: { flex: 1, minWidth: 0 }, titleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { color: "#fff", fontSize: 14, lineHeight: 22, fontWeight: "500", flexShrink: 1 }, visibility: { color: "#fff", borderColor: "#fff", borderWidth: 1, borderRadius: 3, paddingHorizontal: 4, fontSize: 10, lineHeight: 14 },
  subtitle: { flexDirection: "row", alignItems: "center", gap: 6 }, subtitleText: { color: "rgba(255,255,255,0.6)", fontSize: 11, lineHeight: 16 }, subtitleDivider: { width: 1, height: 8, backgroundColor: "rgba(255,255,255,0.2)" }, navActions: { flexDirection: "row", alignItems: "center" }, navButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }, centerText: { color: "#fff" }, retry: { color: "#FE1F4C" },
  seatsScroll: { flexGrow: 0, maxHeight: 260 }, seatsContent: { paddingTop: 16, paddingBottom: 16 },
  feed: { flex: 1 },
  giftFeedRow: { paddingVertical: 3, gap: 3 },
  giftRecordTime: { color: "#FFFFFF80", fontSize: 10, lineHeight: 15 },
  messageRole: { fontSize: 10, fontWeight: "600" },
  activeGiftTool: { backgroundColor: "#FE1F4C24" },
  tabs: { flexDirection: "row", paddingHorizontal: 16, gap: 24 }, tab: { height: 32, alignItems: "center" }, tabText: { fontSize: 14, lineHeight: 22, color: "rgba(255,255,255,0.6)" }, selected: { color: "#fff", fontWeight: "500" }, underline: { position: "absolute", bottom: 0, width: 12, height: 3, borderRadius: 2, backgroundColor: "#FE1F4C" },
  messages: { flex: 1, marginHorizontal: 16, marginTop: 12 }, notice: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 4 }, noticeTitle: { color: "#FF943D", fontSize: 12, lineHeight: 18, fontWeight: "500" }, messageText: { color: "#fff", fontSize: 14, lineHeight: 22 },
  noticeSender: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }, noticeSenderAvatar: { width: 20, height: 20, borderRadius: 10 }, noticeSenderName: { color: "#fff", fontSize: 12, lineHeight: 18, flexShrink: 1 },
  message: { flexDirection: "row", gap: 8, paddingVertical: 6 }, messageAvatar: { width: 36, height: 36, borderRadius: 18 }, messageBody: { flex: 1, gap: 2 }, messageName: { color: "#fff", fontSize: 12, lineHeight: 18 }, bubble: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8 }, empty: { color: "rgba(255,255,255,0.6)", textAlign: "center", marginTop: 32 },
  messageImage: { width: 80, height: 73, borderRadius: 8 },
  error: { color: "#FF943D", paddingHorizontal: 16, fontSize: 12 }, capsules: { paddingHorizontal: 16, paddingVertical: 4, flexDirection: "row", gap: 8 }, capsule: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4 }, capsuleIcon: { width: 16, height: 16 }, capsuleText: { color: "#fff", fontSize: 12, lineHeight: 18, fontWeight: "500" }, navIcon: { width: 24, height: 24 },
  commentBackdrop: StyleSheet.absoluteFill,
  toolbar: { paddingHorizontal: 16, paddingTop: 12, flexDirection: "row", alignItems: "center", gap: 8 }, composer: { flex: 1, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", justifyContent: "center", paddingHorizontal: 12 }, composerText: { color: "#979799", fontSize: 14 }, tool: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" }, up: { width: 72, height: 36, borderRadius: 18, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, upText: { color: "#fff", fontSize: 12, fontWeight: "500" },
});
