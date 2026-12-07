import { UserNickname } from "@/features/auth/UserNickname";
import type { AvatarFrame } from "@/types/avatar";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { ChatBubbleSurface } from "@/features/auth/ChatBubbleBackground";
import { ListAnimationRow, rowAnimationViewability, useAppAnimationsActive, useAnimationRowVisibility, useVerticalAnimationRows } from "@/shared/ui/list-row-animations";
import { fetchRoomGiftRecords, nextGiftPage, type RoomGiftOrder, type RoomGiftRecipient } from "@/features/gift/gift.api";
import { useRoomGifts } from "@/features/gift/use-room-gifts";
import { useRoomGiftPreview } from "@/features/gift/use-room-gift-preview";
import { useGiftPreload } from "@/features/gift/use-gift-preload";
import { useAuthStore } from "@esports/auth";
import { ChevronRight16Regular, Dismiss24Regular } from "@fluentui/react-native-icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import Animated, { interpolate, useAnimatedStyle, useEvent, useSharedValue } from "react-native-reanimated";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import PagerView from "react-native-pager-view";
import { VapPropPlayer } from "@/shared/ui/VapPropPlayer";
import { RNSvgaPlayer } from "rn-newarch-svga-player";
import { invalidatePropResource, usePropResource } from "@/shared/prop-resource-cache";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GiftBlurTarget } from "@/features/gift/components/GiftPanelBackdrop";
import type { PrivateGiftSheetHandle } from "@/features/gift/components/PrivateGiftSheet";
import { RoomGiftPlayback, measureGiftPoint, type RoomGiftPlaybackEntry } from "@/features/gift/components/RoomGiftPlayback";
import { fetchClubDetail } from "@/features/home/api/home.api";
import { createImagePreviewParams } from "@/features/mine/image-preview.params";
import { isRongCloudConnected, subscribeRongCommands, subscribeRongConnectionStatus } from "@/features/message/rongcloud-im";
import { Skeleton } from "@/shared/ui/Skeleton";
import { subscribeCachedVoiceChatAppends } from "@/features/voice-room/voice-room-message-cache";
import { ensureRecordingPermission } from "@/features/voice-room/voice-room-permission";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";
import { displayRoomShareReceipt } from "@/features/match/no-grab-room-share";
import { QuickMatchRoomShareCard } from "@/features/match/components/QuickMatchRoomShareCard";
import { RoomCommentPanel } from "@/shared/ui/RoomCommentPanel";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showSuccessToast, showToast } from "@/shared/ui/app-toast";
import { channelRoomApi, type ChannelRoom } from "../api/channel.api";
import { getChannelGiftCombos, getChannelGiftFeedback, type ChannelGiftNotice } from "../channel-gift-feedback";
import { useChannelGiftBubbles } from "../use-channel-gift-bubbles";
import { mergeChannelGiftRecords } from "../channel-gift-records";
import { useChannelWindow, type ChannelWindowParams } from "../channel-window";
import { buildChannelRoomInviteLink } from "../channel-invite";
import { formatChannelMessageText } from "../channel-member-notice";
import { ROLE_TAG_COLORS } from "../channel-member-roles";
import { useChannelMusicIndicators } from "../use-channel-music-indicators";
import { useChannelReception } from "../use-channel-reception";
import { channelPasswordLockRemaining, parseChannelPasswordRejection, rememberChannelPasswordLock, type ChannelPasswordRejection } from "../channel-password";
import { ChannelMicOfferDialog } from "../components/ChannelMicOfferDialog";
import { ChannelGiftFeedEffects, ChannelGiftNoticeCard } from "../components/ChannelGiftFeed";
import { ChannelGiftRecordList } from "../components/ChannelGiftRecordList";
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
import { useEffectBlocking } from "../hooks/use-effect-blocking";
import { blockedChannelEffects } from "../effect-blocking";
import { useChannelLobby } from "../use-channel-lobby";
import { canViewRoomOrder } from "../room-order-visibility";

// 胶囊/导航图标：设计稿切图（排队中与连麦管理共用麦克风图标，房间列表两个变体同图标已去重）
const dispatchIcon = require("../../../../assets/svgs/channel/capsule-dispatch.svg");
const micCapsuleIcon = require("../../../../assets/svgs/channel/capsule-queue.svg");
const roomListIcon = require("../../../../assets/svgs/channel/capsule-room-list.svg");
const callReceptionIcon = require("../../../../assets/svgs/channel/capsule-call-reception.svg");
// 呼叫中专用弱化图标：白 25% 灰描边电话（设计稿 4108:228381 独立切图，非文字透明度可控的纯色图标）
const callReceptionCallingIcon = require("../../../../assets/svgs/channel/capsule-call-reception-calling.svg");
const navSettingsIcon = require("../../../../assets/svgs/channel/nav-settings.svg");
type ChannelFeedItem = VoiceRoomMessage | { id: string; sentAt: number; giftNotice: ChannelGiftNotice };
const SEATS_PADDING_TOP = 16;

/** 进场横幅昵称最多展示 8 个字符。 */
function formatEntryNickname(nickname?: string) {
  const characters = Array.from(nickname ?? "");
  return characters.length > 8 ? `${characters.slice(0, 8).join("")}…` : characters.join("");
}

/** 底部胶囊按钮（设计稿 3308:141752：16 图标 + 12 Medium 白色文案，白 30% 描边圆角）；
    muted：呼叫中态（设计稿 4108-228380，描边/文字白 25% 弱化、图标换灰色切图、不可点）。
    两个图标都预挂载、用透明度切换（expo-image 首次解码新源是异步的，按需挂载会慢一拍） */
function LobbyCapsule({ icon, label, accessibilityLabel, muted, mutedIcon, onPress }: { icon: number; label: string; accessibilityLabel: string; muted?: boolean; mutedIcon?: number; onPress?: () => void }) {
  return (
    <Pressable accessibilityLabel={accessibilityLabel} onPress={muted ? undefined : onPress} style={[styles.capsule, muted && styles.capsuleMuted]}>
      <View style={styles.capsuleIconWrap}>
        <Image source={icon} style={[styles.capsuleIcon, muted && styles.capsuleIconHidden]} contentFit="contain" />
        {mutedIcon ? <Image source={mutedIcon} style={[styles.capsuleIcon, styles.capsuleIconOverlay, !muted && styles.capsuleIconHidden]} contentFit="contain" /> : null}
      </View>
      <Text style={[styles.capsuleText, muted && styles.capsuleTextMuted]}>{label}</Text>
    </Pressable>
  );
}

// Animated 包装以支持 onPageScroll worklet：驱动 tab 下划线跟手滑动
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

/** 呼叫中倒计时 mm:ss 格式（60 秒起步：01:00 → 00:00，对齐设计稿「呼叫中 00:59」） */
function formatCallCountdown(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

/**
 * 消息发送者展示信息。历史气泡是发出那一刻的定格，昵称、头像、角色一律以消息自身携带的快照为准；
 * 仅当消息没有任何快照（早期缓存，或服务端代发的公屏消息未带资料）时，才回退查当前在房成员——
 * 这类消息的展示会随成员进出变化，属于数据缺失下的兜底，新产生的消息都会带上快照。
 */
function messageSenderInfo(item: VoiceRoomMessage, memberById: Map<string, { nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null; roleName?: string; roleCode?: string }>) {
  const member = item.userId ? memberById.get(String(item.userId)) : undefined;
  return {
    nickname: item.nickname || member?.nickname || (item.userId ? `用户${item.userId}` : "房间消息"),
    avatar: item.avatar || member?.headImage,
    avatarFrame: member?.avatarFrame !== undefined ? member.avatarFrame : item.avatarFrame,
    roleName: item.roleName || member?.roleName,
    roleCode: item.roleCode || member?.roleCode,
  };
}

// 深色房间背景沿用俱乐部详情骨架的半透明配色。
const lobbySkeletonColors = { baseColor: "rgba(255,255,255,.2)", animate: false } as const;

function LobbyLoadingSkeleton({ bottomInset }: { bottomInset: number }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="正在连接房间" accessibilityState={{ busy: true }} style={styles.loadingLayout}>
      <View style={styles.loadingSeats}>
        {[0, 1, 2, 3].map((item) => (
          <View key={item} style={styles.loadingSeat}>
            <Skeleton width={48} height={48} radius={24} {...lobbySkeletonColors} />
            <Skeleton width={32} height={10} radius={5} {...lobbySkeletonColors} />
          </View>
        ))}
      </View>
      <View style={styles.loadingTabs}>
        <Skeleton width={32} height={14} radius={7} {...lobbySkeletonColors} />
        <Skeleton width={56} height={14} radius={7} {...lobbySkeletonColors} />
      </View>
      <View style={styles.loadingMessages}>
        {[0, 1, 2].map((item) => (
          <View key={item} style={styles.loadingMessage}>
            <Skeleton width={36} height={36} radius={18} {...lobbySkeletonColors} />
            <View style={styles.loadingMessageBody}>
              <Skeleton width={72} height={12} radius={6} {...lobbySkeletonColors} />
              <Skeleton width={item === 1 ? "70%" : "90%"} height={32} radius={8} {...lobbySkeletonColors} />
            </View>
          </View>
        ))}
      </View>
      <View style={[styles.loadingToolbar, { paddingBottom: Math.max(bottomInset, 12) }]}>
        <Skeleton width={0} height={36} radius={18} style={styles.loadingComposer} {...lobbySkeletonColors} />
        <Skeleton width={36} height={36} radius={18} {...lobbySkeletonColors} />
        <Skeleton width={36} height={36} radius={18} {...lobbySkeletonColors} />
        <Skeleton width={68} height={36} radius={18} {...lobbySkeletonColors} />
      </View>
    </View>
  );
}

export default function ChannelLobbyScreen({ windowParams, routeDiverged = false }: { windowParams?: ChannelWindowParams; routeDiverged?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const routeParams = useLocalSearchParams<{ clubId?: string; channelId?: string; roomId?: string; roomShareId?: string }>();
  const { clubId, channelId, roomId } = windowParams ?? routeParams;
  const windowMode = useChannelWindow((state) => state.mode);
  const pathname = usePathname();
  const isGiftVisible = windowParams ? windowMode === "open" && !routeDiverged : pathname.startsWith("/club/channel-lobby");
  const appAnimationsActive = useAppAnimationsActive();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.accessToken);
  // 顶部联盟圆形图标：复用俱乐部公开详情接口的 logoUrl
  const clubQuery = useQuery({
    queryKey: ["club", "detail", clubId],
    queryFn: ({ signal }) => fetchClubDetail(String(clubId), signal),
    enabled: Boolean(clubId),
  });
  const effectBlocking = useEffectBlocking(isGiftVisible);
  const blockedEffects = blockedChannelEffects(effectBlocking.settings);
  const roomShareId = windowParams ? undefined : routeParams.roomShareId;
  const { room, mic, members, messages, orders, orderError, onlineCount, speaking, busy, error, permissions, permissionsReady, operate, rejectAllMic, refreshMic, refreshRoom, micOpen, setMicOpen, leave, switchRoom, sendMessage, sendImage, mounts, finishMount, entryEffect, entryEffectLoaded, entryEffectFinished, entryEffectFailed, submitPassword, retry, targetRoomId, passwordBlockedRoom } = useChannelLobby(clubId, channelId, roomId);
  const entryEffectIsVap = entryEffect?.animationType === "VAP";
  const entryEffectSource = usePropResource(entryEffectIsVap || blockedEffects?.entryEffect ? undefined : entryEffect?.animationUrl);
  useEffect(() => {
    if (blockedEffects?.entryEffect && entryEffect) {
      entryEffectFailed(entryEffect.id);
    }
  }, [blockedEffects?.entryEffect, entryEffect, entryEffectFailed]);
  const [suppressedMounts, setSuppressedMounts] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const activeIds = new Set(mounts.map(({ id }) => id));
    const next = new Set([...suppressedMounts].filter((id) => activeIds.has(id)));
    if (blockedEffects?.mountAnimation) {
      mounts.filter(({ pending }) => pending).forEach(({ id }) => next.add(id));
    }
    if (next.size !== suppressedMounts.size || [...next].some((id) => !suppressedMounts.has(id))) {
      // 请求中的坐骑需要记住屏蔽状态，避免关闭屏蔽后迟到的结果再次播放。
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSuppressedMounts(next);
    }
    mounts.forEach(({ id, pending }) => {
      if (!pending && (blockedEffects?.mountAnimation || suppressedMounts.has(id))) {
        finishMount(id);
      }
    });
  }, [blockedEffects?.mountAnimation, mounts, finishMount, suppressedMounts]);
  useEffect(() => {
    if (roomShareId && !busy && room && String(room.id) === roomId && displayRoomShareReceipt(roomShareId, room)) {
      router.setParams({ roomShareId: undefined });
    }
  }, [roomShareId, busy, room, roomId]);
  const [tab, setTab] = useState<"chat" | "orders" | "gifts">("chat");
  // 消息/发单通知/送礼记录三页 pager：tab 点击与手势滑动双向联动（同 ChannelDispatchScreen 模式）
  const tabPagerRef = useRef<PagerView>(null);
  useEffect(() => {
    if (!room?.rongChatroomId || !user?.id) {
      return;
    }
    return subscribeCachedVoiceChatAppends(room.rongChatroomId, (message) => {
      if (message.id.startsWith("room-order-created:") && String(message.userId) === String(user.id)) {
        setTab("orders");
        tabPagerRef.current?.setPage(1);
      }
    });
  }, [room?.rongChatroomId, user?.id]);
  // pager 滑动进度（position + offset），驱动红色下划线在三个 tab 之间跟手移动
  const tabPagerProgress = useSharedValue(0);
  const onTabPagerScroll = useEvent<{ eventName: string; position: number; offset: number }>((event) => {
    "worklet";
    if (event.eventName.endsWith("onPageScroll")) {
      tabPagerProgress.value = event.position + event.offset;
    }
  }, ["onPageScroll"]);
  // 指示条沿 tab 中心连线滑动，需要三个 tab 的实测位置（文案宽度不同，不写死）
  const [tabLayouts, setTabLayouts] = useState<Record<"chat" | "orders" | "gifts", { x: number; width: number } | undefined>>({ chat: undefined, orders: undefined, gifts: undefined });
  const onTabLayout = useCallback((key: "chat" | "orders" | "gifts", event: { nativeEvent: { layout: { x: number; width: number } } }) => {
    const { x, width } = event.nativeEvent.layout;
    setTabLayouts((current) => current[key]?.x === x && current[key]?.width === width ? current : { ...current, [key]: { x, width } });
  }, []);
  const tabIndicatorStyle = useAnimatedStyle(() => {
    const chat = tabLayouts.chat;
    const orders = tabLayouts.orders;
    const gifts = tabLayouts.gifts;
    return {
      opacity: chat && orders ? 1 : 0,
      transform: [{ translateX: interpolate(tabPagerProgress.value, [0, 1, 2], [
        (chat ? chat.x + chat.width / 2 : 0) - 6,
        (orders ? orders.x + orders.width / 2 : 0) - 6,
        (gifts ? gifts.x + gifts.width / 2 : 0) - 6,
      ], "clamp") }],
    };
  }, [tabLayouts]);
  const [membersSheetVisible, setMembersSheetVisible] = useState(false);
  // 在房人员弹层打开时全量补拉房间状态：标题人数与列表成员来自两个接口，平时只靠事件驱动刷新，
  // 打开瞬间用同一批请求落地最新值，缩短两边错位的窗口
  useEffect(() => {
    if (!membersSheetVisible) {
      return;
    }
    refreshRoom();
  }, [membersSheetVisible, refreshRoom]);
  // 房间列表弹层：底部「房间列表」胶囊拉起，支持分组折叠浏览与切房
  const [roomListVisible, setRoomListVisible] = useState(false);
  // 连麦管理弹层：管理角色（会长/语聊接待）点底部「连麦管理」胶囊拉起，承载麦序审批
  const [micManageVisible, setMicManageVisible] = useState(false);
  // 麦序排队列表弹层：排队中的用户点底部「排队中」胶囊拉起，仅展示名单
  const [queueSheetVisible, setQueueSheetVisible] = useState(false);
  useEffect(() => {
    if (!queueSheetVisible && !micManageVisible) {
      return;
    }
    const timer = setInterval(() => { refreshMic(); }, 4000);
    return () => clearInterval(timer);
  }, [queueSheetVisible, micManageVisible, refreshMic]);
  // 点了房间列表里的普通房：列表收场后弹确认框，确认后才切房
  const [pendingRoom, setPendingRoom] = useState<ChannelRoom | null>(null);
  // 点了房间列表里的密码房：列表收场后弹输密框，密码校验通过才切房（3308-140560/140567/140574）
  const [passwordRoom, setPasswordRoom] = useState<ChannelRoom | null>(null);
  const [passwordDialogVisible, setPasswordDialogVisible] = useState(false);
  // 密码房输密框打开时的锁定剩余秒数（锁定登记跨弹窗开关保持，锁内直接以锁定态打开）
  const [passwordDialogLockSeconds, setPasswordDialogLockSeconds] = useState(0);
  // 进房密码拦截（初始进入/切房被服务端密码拦下）：自动弹输密框，取消后由中央「输入密码」入口重新拉起（3231-122113）
  const [entryPasswordVisible, setEntryPasswordVisible] = useState(false);
  // 进房输密框打开时的锁定剩余秒数（同上）
  const [entryPasswordLockSeconds, setEntryPasswordLockSeconds] = useState(0);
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
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 进房成功/流程进行中即收起输密框，联动房间状态
      setEntryPasswordVisible(false);
      return;
    }
    if (error.includes("密码")) {
      const entryRoomId = targetRoomId ?? passwordBlockedRoom?.id ?? roomId;
      // 锁定中的房间：弹窗直接以锁定态打开，锁内不再放行输密（后端锁定期连正确密码也拒绝）
      setEntryPasswordLockSeconds(entryRoomId ? channelPasswordLockRemaining(String(entryRoomId)) : 0);
      setEntryPasswordVisible(true);
    }
  }, [busy, room, error, targetRoomId, passwordBlockedRoom, roomId]);
  const listRef = useRef<FlatList<ChannelFeedItem>>(null);
  const historyRoomKey = room?.rongChatroomId;
  const chatAnimationRows = useAnimationRowVisibility(historyRoomKey);
  const noticeAnimationRows = useAnimationRowVisibility(historyRoomKey);
  const seatAnimationRows = useVerticalAnimationRows(historyRoomKey, SEATS_PADDING_TOP);
  const roomAnimationsActive = isGiftVisible && appAnimationsActive;
  const [chatPosition, setChatPosition] = useState({ roomKey: historyRoomKey, readingHistory: false });
  // 看最新消息时保持偏移 0，翻阅旧消息才启用可见项锚点。
  const readingHistory = chatPosition.roomKey === historyRoomKey && chatPosition.readingHistory;
  if (chatPosition.roomKey !== historyRoomKey) {
    setChatPosition({ roomKey: historyRoomKey, readingHistory: false });
  }
  const [newMessagesRoom, setNewMessagesRoom] = useState<string | null>(null);
  const hasNewMessages = Boolean(historyRoomKey && newMessagesRoom === historyRoomKey);
  function onChatScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset } = event.nativeEvent;
    // 倒置列表里最新消息在偏移 0，向旧消息滚动时偏移增加。
    const readingOlderMessages = contentOffset.y > 48;
    setChatPosition((position) => position.roomKey === historyRoomKey && position.readingHistory === readingOlderMessages
      ? position : { roomKey: historyRoomKey, readingHistory: readingOlderMessages });
    if (!readingOlderMessages && hasNewMessages) {
      setNewMessagesRoom(null);
    }
  }
  function showLatestChatMessages() {
    setChatPosition({ roomKey: historyRoomKey, readingHistory: false });
    setNewMessagesRoom(null);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }
  const [giftComboTop, setGiftComboTop] = useState(68);
  const [giftFeedLayout, setGiftFeedLayout] = useState<{ y: number; height: number }>();
  const measureGiftFeed = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    const { y, height } = nativeEvent.layout;
    setGiftFeedLayout((previous) => previous?.y === y && previous.height === height ? previous : { y, height });
  }, []);
  const measureGiftComboAnchor = useCallback((event: LayoutChangeEvent) => {
    // 连击贴在系统提示下方，字号或屏宽变化时仍不遮挡提示内容。
    const { y, height } = event.nativeEvent.layout;
    setGiftComboTop(y + height + 16);
  }, []);
  const giftRoomKey = room && user?.id && token ? `channel:${room.id}:${room.roomVersion}` : "";
  const [giftScope, setGiftScope] = useState(giftRoomKey);
  const [giftPanel, setGiftPanel] = useState<{ recipient?: RoomGiftRecipient; onMic: boolean } | null>(null);
  const [giftPanelOpen, setGiftPanelOpen] = useState(false);
  const [pendingGiftMember, setPendingGiftMember] = useState<MemberProfileCardMember | null>(null);
  const [pendingGiftOrders, setPendingGiftOrders] = useState<RoomGiftOrder[]>([]);
  const [giftPlayback, setGiftPlayback] = useState<RoomGiftPlaybackEntry[]>([]);
  const giftPanelRef = useRef<PrivateGiftSheetHandle>(null);
  const giftBlurTarget = useRef<View>(null);
  const giftOriginRef = useRef<View>(null);
  const { foreground: giftForeground, warmGift: idleGift } = useGiftPreload({ active: isGiftVisible, token: token ?? "", shopType: "ROOM", scopeKey: giftRoomKey });
  const { bubbles: giftBubbles, receive: receiveGiftBubble, finish: finishGiftBubble } = useChannelGiftBubbles(giftRoomKey, isGiftVisible && giftForeground && !blockedEffects?.giftBanner);
  const giftPreview = useRoomGiftPreview(isGiftVisible && giftRoomKey ? `${giftRoomKey}:${selfUserId}` : "", giftOriginRef);
  const giftButtonRef = useRef<View>(null);
  const giftSeats = useRef(new Map<string, View>());
  const roomMembers = useMemo(() => new Map(members.map((member) => [String(member.userId), member])), [members]);
  const micGiftRecipients = useMemo(() => [...(mic?.seats ?? [])]
    .sort((left, right) => left.seatNo - right.seatNo)
    .filter(({ userId }) => userId && String(userId) !== String(selfUserId))
    .map(({ userId }) => {
      const member = roomMembers.get(String(userId));
      return { userId: String(userId), nickname: member?.nickname || `用户${userId}`, avatar: member?.headImage };
    }), [mic?.seats, roomMembers, selfUserId]);
  const giftMembers = useMemo(() => members.map((member) => ({
    userId: String(member.userId), nickname: member.nickname || `用户${member.userId}`, avatar: member.headImage,
  })), [members]);
  const micGiftRecipientIds = useMemo(() => new Set(micGiftRecipients.map(({ userId }) => userId)), [micGiftRecipients]);
  const giftPanelVisible = Boolean(giftRoomKey && giftPanel && giftPanelOpen);
  if (giftScope !== giftRoomKey) {
    setGiftScope(giftRoomKey);
    setGiftPanel(null);
    setGiftPanelOpen(false);
    setPendingGiftMember(null);
    setPendingGiftOrders([]);
    setGiftPlayback([]);
    setTab("chat");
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
    receiveGiftBubble(order);
    const origin = measureGiftPoint(giftOriginRef.current);
    setGiftPlayback((queue) => queue.some((entry) => entry.order.id === order.id) ? queue : [...queue, { order, origin }]);
  }, [receiveGiftBubble]);
  const roomGifts = useRoomGifts(giftRoomKey, room?.rongChatroomId, handleGiftSent);
  const roomGiftOrders = roomGifts.orders;
  const giftFeedback = useMemo(() => getChannelGiftFeedback(roomGiftOrders), [roomGiftOrders]);
  const giftCombos = useMemo(() => pendingGiftOrders.length
    ? getChannelGiftCombos(roomGiftOrders, pendingGiftOrders) : giftFeedback.combos,
  [giftFeedback.combos, pendingGiftOrders, roomGiftOrders]);
  const giftRecords = useInfiniteQuery({
    queryKey: ["gift", "room-records", room?.id == null ? undefined : String(room.id), token],
    queryFn: ({ pageParam, signal }) => fetchRoomGiftRecords(token!, String(room!.id), pageParam, signal),
    getNextPageParam: nextGiftPage,
    initialPageParam: 1,
    enabled: Boolean(giftRoomKey && isGiftVisible && tab === "gifts"),
  });
  const giftRecordNotices = useMemo(() => mergeChannelGiftRecords(
    giftRecords.data?.pages.flatMap((page) => page.records ?? []) ?? [], roomGiftOrders,
  ), [giftRecords.data, roomGiftOrders]);
  function loadMoreGiftRecords() {
    if (giftRecords.hasNextPage && !giftRecords.isFetching) {
      giftRecords.fetchNextPage();
    }
  }
  const closeGiftPanel = useCallback(() => setGiftPanelOpen(false), []);
  const dismissGiftOptions = useCallback(() => giftPanelRef.current?.dismiss(), []);
  const openGiftRecharge = useCallback(() => router.push("/star-recharge"), []);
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
    setGiftPanelOpen(true);
    setGiftPanel({ onMic, recipient: member ? {
      userId: member.userId,
      nickname: original?.nickname || member.nickname || `用户${member.userId}`,
      avatar: original?.headImage || member.avatar,
    } : undefined });
  }
  const lastMessageId = messages.at(-1)?.id;
  const previousMessageId = useRef(lastMessageId);
  const [messageConnection, setMessageConnection] = useState<"connected" | "connecting" | "timeout" | "terminal">(() => isRongCloudConnected() ? "connected" : "connecting");
  // 上一帧消息连接状态：仅在状态迁移时弹 Toast，跳过首帧（首帧 connecting 是建立连接，不是重连）；
  // 房间窗口未打开（已离开/最小化/注销清理）时不提示
  const prevMessageConnectionRef = useRef<"connected" | "connecting" | "timeout" | "terminal" | null>(null);
  const channelWindowOpen = useChannelWindow((state) => state.mode === "open");
  useEffect(() => {
    const previous = prevMessageConnectionRef.current;
    prevMessageConnectionRef.current = messageConnection;
    if (channelWindowOpen === false || previous == null || messageConnection === previous || messageConnection === "connected") {
      return;
    }
    showToast(messageConnection === "terminal" ? "消息连接已断开" : "消息连接中，请稍候…");
  }, [messageConnection, channelWindowOpen]);
  const [micPending, setMicPending] = useState(false);
  const [seatPending, setSeatPending] = useState(false);
  const seatPendingRef = useRef(false);
  useEffect(() => {
    const unsubscribe = subscribeRongConnectionStatus(setMessageConnection);
    return () => { unsubscribe(); };
  }, []);
  useEffect(() => {
    if (previousMessageId.current && lastMessageId && previousMessageId.current !== lastMessageId && readingHistory) {
      setNewMessagesRoom(historyRoomKey ?? null);
    }
    previousMessageId.current = lastMessageId;
  }, [historyRoomKey, lastMessageId, readingHistory]);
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
  // 代客派单权限位（服务端按俱乐部岗位下发，仅语聊接待）：「代客派单」入口与订单气泡「取消订单」按钮的展示口径，
  // 与 PC 端入口、服务端代客下单准入一致；后端以同口径复核
  const canDispatchOrder = Boolean(permissions?.canDispatchOrder);
  // 排队人数：对齐 PC 端 currentQueueCount，取当前麦序队列整体长度
  const queueCount = mic?.queue.length ?? 0;
  // 发单通知展示本人可见的订单邀请，包括指定本人接单的邀请；
  // 邀请详情由订单轮询补齐，未参与派单拉不到详情、或历史遗留在公屏之外的邀请都不进本页签
  const selfId = String(user?.id ?? "");
  const memberById = useMemo(() => new Map(members.map((member) => [String(member.userId), member])), [members]);
  // 包房音乐：PC 端在房间操作区播放音乐时，融云聊天室 KV 带播放标识（20s 心跳续期、60s TTL），
  // 据此在麦位头像右上角展示音乐角标，知道房间谁在放音乐
  const musicByUser = useChannelMusicIndicators(room?.rongChatroomId, room?.roomVersion != null ? String(room.roomVersion) : undefined);
  // 呼叫接待（对齐 PC 端 useChannelReception）：仅普通用户可见（负责人/语聊接待不展示）；
  // 呼叫为房间实例内全局唯一，60s 冷却期内按钮呈「呼叫中 {n}s」弱化态，接待入房后消失
  const reception = useChannelReception({
    roomId: room?.id != null ? String(room.id) : undefined,
    roomVersion: room?.roomVersion != null ? String(room.roomVersion) : undefined,
    rongChatroomId: room?.rongChatroomId,
    token: token ?? undefined,
    members,
  });
  const orderById = useMemo(() => new Map(orders.map((order) => [String(order.inviteId), order])), [orders]);
  const noticeMessages = messages.flatMap((message) => {
    if (!message.orderInviteId) {
      return [];
    }
    const invite = orderById.get(String(message.orderInviteId));
    if (!invite || !canViewRoomOrder(invite, selfId)) {
      return [];
    }
    return [message];
  });
  // 公屏聊天列表：代客下单气泡仅订单参与方可见——orders 轮询已按 canViewRoomOrder（创建人/买家/被指定陪玩）过滤，
  // 查得到邀请即本人可见；邀请未命中时保留给发单本人（本地即时上屏不等轮询）与接待/联盟管理
  // （保留他人订单的摘要气泡与取消入口）；其余成员（含未参与派单的陪玩）整条隐藏，不在消息列表看到别人的下单卡片
  const chatMessages = useMemo(() => messages.filter((message) => {
    if (!message.orderInviteId) {
      return true;
    }
    if (orderById.has(String(message.orderInviteId))) {
      return true;
    }
    return canDispatchOrder || String(message.userId ?? "") === selfId;
  }), [messages, orderById, canDispatchOrder, selfId]);
  const chatFeed = useMemo<ChannelFeedItem[]>(() => {
    if (!giftFeedback.notices.length) {
      return [...chatMessages].reverse();
    }
    return [...chatMessages, ...giftFeedback.notices.map((giftNotice) => ({ id: `gift:${giftNotice.id}`, sentAt: giftNotice.sentAt, giftNotice }))]
      .sort((left, right) => right.sentAt - left.sentAt);
  }, [giftFeedback.notices, chatMessages]);

  const close = useCallback(async () => {
    try {
      await leave();
      if (windowParams) {
        useChannelWindow.getState().close();
      } else {
        router.back();
      }
    } catch (cause) {
      Alert.alert("退出失败", cause instanceof Error ? cause.message : "请稍后重试");
    }
  }, [leave, windowParams]);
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
    if (windowParams) {
      useChannelWindow.getState().minimize();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  }, [windowParams]);
  // 关闭聊天面板：面板内部随键盘收起自行回调，这里只负责状态复位。
  // useCallback 固定引用，避免面板键盘监听 effect 随父级渲染反复解绑重挂；
  // 须声明在返回键监听 effect 之前（编译期静态检查不允许先引用后声明）
  const closeComment = useCallback(() => {
    setCommentOpen(false);
  }, []);
  useEffect(() => {
    // 窗口模式下栈顶偏离锚点（routeDiverged，与 ChannelWindowHost 隐藏窗口同一判定）= 二级页已压栈，
    // 返回键必须归二级页默认返回（弹出该页），不能被这里吞掉做无视觉变化的缩小——
    // 否则订单页等二级页第一次按返回没反应，要按两次才能离开（房间管理/代客派单二级页同理不接管）
    if (windowParams && (routeDiverged || windowMode !== "open" || pathname.startsWith("/club/channel-room-management") || pathname.startsWith("/club/channel-dispatch"))) {
      return;
    }
    if (!windowParams && !pathname.startsWith("/club/channel-lobby")) {
      return;
    }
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
      // 左/右滑返回手势与返回键同为缩小（对齐语聊房返回即最小化：音频/IM 会话保持，
      // 悬浮胶囊承接恢复入口）；在房才能缩小，未在房（加载中/进房失败）无可缩小，维持关闭窗口，
      // 进房中断由 enter 的取消清理兜底；真正退出房间仍走右上角关闭按钮的二次确认
      if (!room) {
        close();
        return true;
      }
      minimize();
      return true;
    });
    return () => listener.remove();
  }, [commentOpen, closeComment, close, minimize, room, routeDiverged, windowParams, windowMode, pathname, dismissGiftOptions, giftPanelVisible]);
  useEffect(() => {
    if (!isGiftVisible) {
      // 大厅作为全局窗口常驻，隐藏时清理播放和礼物弹层，避免在其他页面继续展示。
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGiftPlayback([]);
      setGiftPanelOpen(false);
      setPendingGiftMember(null);
    }
  }, [isGiftVisible]);
  async function performSeatOperation(action: { type: string; seatNo?: number; micId?: string; entryId?: string; offerId?: string }) {
    if (seatPendingRef.current) {
      return;
    }
    seatPendingRef.current = true;
    setSeatPending(true);
    try {
      const result = await operate(action);
      if (!result) {
        showToast("麦位操作未完成，请稍后重试");
      }
    } finally {
      seatPendingRef.current = false;
      setSeatPending(false);
    }
  }
  function pressSeat(seatNo: number) {
    performSeatOperation({ type: "UP", seatNo });
  }
  // 点面板外部：先收键盘（触发面板内部键盘事件联动），再确定性关闭
  function dismissCommentFromOutside() {
    Keyboard.dismiss();
    closeComment();
  }

  // 麦克风开关（对齐 PC 端 ChannelAudioPanel.toggleMic）：开麦前先过权限流程，
  // 切换由大厅 setMicOpen 完成；开麦以 SDK 确认发布成功为准，未上麦只记录偏好，各自给出准确提示
  async function handleToggleMic() {
    if (micPending) {
      return;
    }
    const next = !micOpen;
    setMicPending(true);
    try {
      if (next) {
        const granted = await ensureRecordingPermission();
        if (!granted) {
          return;
        }
      }
      const result = await setMicOpen(next);
      if (result === "applied") {
        showToast(next ? "已开麦" : "已闭麦");
        return;
      }
      if (result === "preferred") {
        showToast(next ? "已开启麦克风，上麦后自动开麦" : "上麦后默认闭麦");
        return;
      }
      if (result === "closed-unsynced") {
        showToast("已在本地闭麦，房间内状态同步失败，请重试");
        return;
      }
      showToast(next ? "开麦未生效，请稍后重试" : "闭麦失败，请稍后重试");
    } catch {
      showToast("麦克风操作失败，请稍后重试");
    } finally {
      setMicPending(false);
    }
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
      // 锁定中的房间：弹窗直接以锁定态打开（输入禁用+倒计时），不再放行输密
      setPasswordDialogLockSeconds(channelPasswordLockRemaining(String(target.id)));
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
      const rejection = parseChannelPasswordRejection(cause instanceof Error ? cause.message : "进入房间失败，请稍后重试");
      // 锁定跨弹窗登记：关掉再点同一房间直接以锁定态打开，锁内不再放行输密
      if (rejection.kind === "locked") { rememberChannelPasswordLock(String(target.id), rejection.secondsLeft); }
      return rejection;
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
      const rejection = parseChannelPasswordRejection(cause instanceof Error ? cause.message : "进入房间失败，请稍后重试");
      // 锁定跨弹窗登记：关掉再触发同一房间的输密框直接以锁定态打开，锁内不再放行输密
      if (rejection.kind === "locked") { rememberChannelPasswordLock(String(entryRoomId), rejection.secondsLeft); }
      return rejection;
    }
    // 预检通过：锁定到该房间带密码重进，不再从头逐个尝试候选房
    submitPassword(value, String(entryRoomId));
    return null;
  }

  // 点击聊天图片：把当前已加载的图片消息按时间序组成列表带进大图预览，左右滑动可翻看聊天里
  // 上下的图片（对齐私聊消息的预览体验；频道房图片是 OSS 直链，走 ImagePreview 参数即可，
  // 无需私聊那套融云下载会话）
  function openMessageImage(imageUrl: string) {
    const imageUrls = messages.filter((message) => message.imageUrl).map((message) => String(message.imageUrl));
    const index = Math.max(0, imageUrls.indexOf(imageUrl));
    router.push({ pathname: "/image-preview", params: createImagePreviewParams(imageUrls, index) });
  }

  // 取消输密视为放弃进房：退出频道大厅回俱乐部首页。进房失败后流程已自行清理连接，无需 leave 退房
  function closeEntryPassword() {
    setEntryPasswordVisible(false);
    if (windowParams) {
      useChannelWindow.getState().close();
      return;
    }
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

  const toolbarBottom = Math.max(insets.bottom, 12);

  return (
    <View style={styles.screen}>
      <GiftBlurTarget ref={giftBlurTarget} style={styles.screen}>
      {/* 房间背景：优先移动端有效背景（管理端配置远端主题后由 15s 房间刷新同步），旧数据回落 PC 图，未配置用内置默认 */}
      <Image source={room?.mobileBackgroundUrl ? { uri: room.mobileBackgroundUrl } : room?.backgroundUrl && !room.backgroundUrl.startsWith("theme:") ? { uri: room.backgroundUrl } : require("../../../../assets/images/channel/lobby-background.png")} style={StyleSheet.absoluteFill} contentFit="fill" />
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <View style={styles.roomTitle}>
          <Image source={clubQuery.data?.logoUrl ? { uri: clubQuery.data.logoUrl } : require("../../../../assets/images/channel/club-icon.png")} style={styles.clubIcon} contentFit="cover" />
          <View style={styles.titleText}>
            <View style={styles.titleRow}><Text style={styles.title} numberOfLines={1}>{room?.roomName || "派单大厅"}</Text><Text style={styles.visibility}>{room?.accessType === "PASSWORD" ? "密码" : "公开"}</Text></View>
            <Pressable accessibilityLabel="查看在房人员" onPress={() => setMembersSheetVisible(true)} style={styles.subtitle}>
              <Text style={styles.subtitleText}>{mic?.micMode === "QUEUE" ? "麦序模式" : "自由模式"}</Text>
              <View style={styles.subtitleDivider} />
              <Text style={styles.subtitleText}>{onlineCount == null ? "--" : onlineCount} 人在房</Text>
              {/* 箭头与「N 人在房」的间距比行内统一 gap 收 2：负 margin 单独收紧，不影响前段间距 */}
              <ChevronRight16Regular color="rgba(255,255,255,0.6)" style={{ marginLeft: -2 }} />
            </Pressable>
          </View>
        </View>
        {/* 顶部按钮组：静态渲染，无入场/布局动画——管理角色权限异步就绪时按钮直接出现，
            避免 LinearTransition 过渡造成按钮跳动、关闭按钮被挤出可视区 */}
        <View style={styles.navActions}>
          {/* 分享：复制频道大厅邀请链接到剪贴板（对齐 PC 端分享逻辑），提示带成功标志 */}
          <Pressable accessibilityLabel="分享房间" onPress={handleShareLobby} style={styles.navButton}><ShareCircleIcon size={24} color="#fff" /></Pressable>
          {/* 设置：管理角色（会长/语聊接待）可见，交互后续接房间设置面板，先占位 */}
          {isAdminRole ? <Pressable accessibilityLabel="房间设置" onPress={() => { if (room?.id) { router.push({ pathname: "/club/channel-room-management", params: { roomId: String(room.id), onlineCount: String(onlineCount ?? 0) } }); } }} style={styles.navButton}><Image source={navSettingsIcon} style={styles.navIcon} contentFit="contain" /></Pressable> : null}
          {/* 最小化：收起为悬浮胶囊，音频会话保持 */}
          <Pressable accessibilityLabel="最小化房间" disabled={!room} onPress={minimize} style={[styles.navButton, !room && { opacity: 0.45 }]}><MinimizeIcon size={24} color="#fff" /></Pressable>
          <Pressable accessibilityLabel="退出房间" onPress={requestClose} style={styles.navButton}><Dismiss24Regular color="#fff" /></Pressable>
        </View>
      </View>
      {busy ? <LobbyLoadingSkeleton bottomInset={insets.bottom} /> : !room ? (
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
          <View style={styles.seatsContainer}>
            <ScrollView
              key={historyRoomKey}
              style={styles.seatsScroll}
              contentContainerStyle={styles.seatsContent}
              onLayout={seatAnimationRows.onLayout}
              onScroll={seatAnimationRows.onScroll}
              scrollEventThrottle={16}
            >
              {mic ? <ChannelSeats
                state={mic}
                members={members}
                speaking={speaking}
                musicByUser={musicByUser}
                onSeatPress={pressSeat}
                onMemberPress={(member) => setProfileMember({ ...member, avatar: member.headImage })}
                onAvatarRef={giftRoomKey ? registerGiftSeat : undefined}
                animationRows={seatAnimationRows}
                animationsActive={roomAnimationsActive}
              /> : error ? <Pressable onPress={retry}><Text style={styles.retry}>麦位加载失败，点击重试</Text></Pressable> : <ActivityIndicator color="#fff" />}
            </ScrollView>
            {entryEffect && (entryEffectIsVap || entryEffectSource) && !blockedEffects?.entryEffect ? (
              <View pointerEvents="none" style={styles.entryEffect}>
                {entryEffectIsVap ? (
                  <VapPropPlayer
                    key={entryEffect.id}
                    source={entryEffect.animationUrl}
                    loops={1}
                    style={styles.entryEffectPlayer}
                    onLoaded={() => entryEffectLoaded(entryEffect.id)}
                    onFinished={() => entryEffectFinished(entryEffect.id)}
                    onError={() => entryEffectFailed(entryEffect.id)}
                  />
                ) : entryEffectSource ? (
                  <RNSvgaPlayer
                    key={entryEffect.id}
                    source={entryEffectSource}
                    align="center"
                    autoPlay
                    loops={1}
                    style={styles.entryEffectPlayer}
                    onLoaded={() => entryEffectLoaded(entryEffect.id)}
                    onFinished={() => entryEffectFinished(entryEffect.id)}
                    onError={() => {
                      invalidatePropResource(entryEffect.animationUrl).catch(() => {});
                      entryEffectFailed(entryEffect.id);
                    }}
                  />
                ) : null}
                <View style={styles.entryEffectTextRow}>
                  {entryEffect.gradeName ? (
                    <Text numberOfLines={1} style={[styles.entryEffectText, styles.entryEffectGrade]}>
                      {`${entryEffect.gradeName}${entryEffect.gradeName.endsWith("会员") ? "" : "会员"} `}
                    </Text>
                  ) : null}
                  <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.entryEffectText, styles.entryEffectNickname]}>
                    @{formatEntryNickname(entryEffect.nickname)}
                  </Text>
                  <Text style={styles.entryEffectText}> 进入了房间</Text>
                </View>
              </View>
            ) : null}
          </View>
          <View style={styles.tabs}>
            <Pressable onLayout={(event) => onTabLayout("chat", event)} onPress={() => { setTab("chat"); tabPagerRef.current?.setPage(0); }} style={styles.tab}><Text style={[styles.tabText, tab === "chat" && styles.selected]}>消息</Text></Pressable>
            <Pressable onLayout={(event) => onTabLayout("orders", event)} onPress={() => { setTab("orders"); tabPagerRef.current?.setPage(1); }} style={styles.tab}><Text style={[styles.tabText, tab === "orders" && styles.selected]}>发单通知</Text></Pressable>
            {giftRoomKey ? <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === "gifts" }} onLayout={(event) => onTabLayout("gifts", event)} onPress={() => { setTab("gifts"); tabPagerRef.current?.setPage(2); }} style={styles.tab}><Text style={[styles.tabText, tab === "gifts" && styles.selected]}>送礼记录</Text></Pressable> : null}
            {/* 红色指示条单条挂在 tab 栏坐标系，随 pager 进度沿 tab 中心连线滑动（对齐首页/派单屏跟手体验） */}
            <Animated.View pointerEvents="none" style={[styles.underline, tabIndicatorStyle]} />
          </View>
          <View style={styles.feed} onLayout={measureGiftFeed}>
            {/* PagerView 8 会直接读取子节点 props；未就绪时用空数组移除礼物页，不能传 null。 */}
            <AnimatedPagerView key={giftRoomKey} ref={tabPagerRef} style={styles.pager} initialPage={tab === "gifts" ? 2 : tab === "orders" ? 1 : 0} onPageScroll={onTabPagerScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>} onPageSelected={(event) => setTab(event.nativeEvent.position === 2 ? "gifts" : event.nativeEvent.position === 1 ? "orders" : "chat")}>
            <View style={styles.pagerPage} collapsable={false}>
              <FlatList
                key={historyRoomKey}
                ref={listRef}
                inverted
                contentContainerStyle={styles.chatContent}
                onScroll={onChatScroll}
                scrollEventThrottle={16}
                maintainVisibleContentPosition={readingHistory ? { minIndexForVisible: 0 } : undefined}
                style={styles.messages}
                data={chatFeed}
                keyExtractor={(item) => item.id}
                viewabilityConfig={rowAnimationViewability}
                onViewableItemsChanged={chatAnimationRows.updateVisibleRows}
                ListFooterComponent={<>
                  <View onLayout={measureGiftComboAnchor} style={styles.notice}>
                    <Text style={styles.noticeTitle}>系统消息</Text>
                    <Text style={styles.noticeText}>官方倡导绿色互动，请勿发布违法、低俗暴力、广告等内容，禁止违规私下交易，频道内容采取24小时人工巡查，如有任何违规信息，请及时举报，以防上当受骗！平台倡导理性消费，严禁未成年人打赏！</Text>
                  </View>
                  {room.notice?.trim() ? (
                    <View style={styles.notice}>
                      <Text style={styles.noticeTitle}>房间公告</Text>
                      <Text style={styles.noticeText}>{room.notice}</Text>
                    </View>
                  ) : null}
                </>}
                renderItem={({ item }) => {
                  const playAnimations = roomAnimationsActive && tab === "chat";
                  if ("giftNotice" in item) {
                    return (
                      <ListAnimationRow visibility={chatAnimationRows} rowKey={item.id} active={playAnimations}>
                        <View style={styles.giftFeedRow}>
                          <ChannelGiftNoticeCard notice={item.giftNotice} frame={memberById.get(String(item.giftNotice.sender.userId))?.avatarFrame} />
                        </View>
                      </ListAnimationRow>
                    );
                  }
                  const sender = messageSenderInfo(item, memberById);
                  const member = item.userId ? memberById.get(String(item.userId)) : undefined;
                  const roleColor = sender.roleCode ? ROLE_TAG_COLORS[sender.roleCode] : undefined;
                  const avatar = <UserAvatar userId={item.userId} frame={sender.avatarFrame} source={sender.avatar ? { uri: sender.avatar } : require("../../../../assets/images/avatar_default.webp")} size={36} imageStyle={styles.messageAvatar} />;
                  return (
                    <ListAnimationRow visibility={chatAnimationRows} rowKey={item.id} active={playAnimations}>
                      <View style={styles.message}>
                        {item.userId ? (
                          <Pressable accessibilityLabel="查看用户信息" onPress={() => setProfileMember({ userId: String(item.userId), nickname: sender.nickname, avatar: sender.avatar, avatarFrame: sender.avatarFrame, roleCode: sender.roleCode })}>
                            {avatar}
                          </Pressable>
                        ) : avatar}
                        <View style={styles.messageBody}>
                          <View style={styles.messageName}>
                            {sender.roleName && roleColor ? (
                              <View style={[styles.roleTag, { backgroundColor: roleColor.bg }]}>
                                <Text style={[styles.roleTagText, { color: roleColor.text }]}>{sender.roleName}</Text>
                              </View>
                            ) : null}
                            <UserNickname userId={item.userId} numberOfLines={1} style={styles.messageNameText}>{sender.nickname}</UserNickname>
                            <SessionUserBadges userId={item.userId} badges={member?.badges} height={10} />
                          </View>
                          <ChatBubbleSurface
                            enabled={!item.orderInviteId && !item.quickMatchShare && !item.imageUrl}
                            userId={item.userId}
                            bubble={member?.chatBubble}
                            style={item.orderInviteId || item.quickMatchShare ? undefined : item.imageUrl ? styles.bubbleHug : [styles.bubble, styles.bubbleHug]}
                          >
                            {(bubbleTextColor) => item.quickMatchShare ? <QuickMatchRoomShareCard card={item.quickMatchShare} />
                              : item.orderInviteId && orderById.get(String(item.orderInviteId)) ? <RoomOrderNoticeCard invite={orderById.get(String(item.orderInviteId))!} canCancelOrder={canDispatchOrder} />
                              : item.orderInviteId ? <RoomOrderPublicNotice summary={item.orderInviteSummary} canCancelOrder={canDispatchOrder} orderInviteId={item.orderInviteId} token={token} />
                              : item.imageUrl ? (
                                <Pressable accessibilityLabel="查看图片" onPress={() => openMessageImage(String(item.imageUrl))}>
                                  <Image source={{ uri: item.imageUrl }} style={styles.messageImage} contentFit="cover" />
                                </Pressable>
                              ) : <Text style={[styles.messageText, item.kind === "system" ? styles.noticeText : bubbleTextColor ? { color: bubbleTextColor } : undefined]}>{formatChannelMessageText(item)}</Text>}
                          </ChatBubbleSurface>
                        </View>
                      </View>
                    </ListAnimationRow>
                  );
                }}
              />
              {hasNewMessages ? <Pressable accessibilityLabel="查看新消息" onPress={showLatestChatMessages} style={styles.newMessages}><Text style={styles.newMessagesText}>查看新消息 ↓</Text></Pressable> : null}
            </View>
            <View style={styles.pagerPage} collapsable={false}>
              <FlatList
                key={historyRoomKey}
                style={styles.messages}
                contentContainerStyle={styles.messageInsets}
                data={noticeMessages}
                keyExtractor={(item) => item.id}
                viewabilityConfig={rowAnimationViewability}
                onViewableItemsChanged={noticeAnimationRows.updateVisibleRows}
                ListEmptyComponent={<Text style={styles.empty}>暂无发单通知</Text>}
                renderItem={({ item }) => {
                  const invite = orderById.get(String(item.orderInviteId));
                  const noticeMember = memberById.get(String(invite?.creatorUserId ?? item.userId));
                  const playAnimations = roomAnimationsActive && tab === "orders";
                  return (
                    <ListAnimationRow visibility={noticeAnimationRows} rowKey={item.id} active={playAnimations}>
                      <View style={styles.noticeStack}>
                        <View style={styles.noticeSender}>
                          <UserAvatar
                            userId={invite?.creatorUserId ?? item.userId}
                            frame={noticeMember?.avatarFrame !== undefined ? noticeMember.avatarFrame : item.avatarFrame}
                            source={invite?.creatorAvatar || item.avatar ? { uri: invite?.creatorAvatar || item.avatar } : require("../../../../assets/images/avatar_default.webp")}
                            size={20}
                            imageStyle={styles.noticeSenderAvatar}
                          />
                          <UserNickname userId={invite?.creatorUserId ?? item.userId} style={styles.noticeSenderName} numberOfLines={1}>{invite?.creatorNickname || item.nickname || "接待"}</UserNickname>
                        </View>
                        {invite ? <RoomOrderNoticeCard invite={invite} canCancelOrder={canDispatchOrder} /> : <RoomOrderPublicNotice summary={item.orderInviteSummary} canCancelOrder={canDispatchOrder} orderInviteId={item.orderInviteId} token={token} />}
                      </View>
                    </ListAnimationRow>
                  );
                }}
              />
            </View>
              {giftRoomKey ? <View key="gifts" style={styles.pagerPage} collapsable={false}>
                <ChannelGiftRecordList
                  active={isGiftVisible && tab === "gifts"}
                  records={giftRecordNotices}
                  onLoadMore={loadMoreGiftRecords}
                  onRefresh={() => giftRecords.refetch()}
                  refreshing={giftRecords.isRefetching}
                  loading={giftRecords.isLoading}
                  failed={giftRecords.isError}
                />
              </View> : []}
            </AnimatedPagerView>
          </View>
          {error || (tab === "orders" && orderError) ? <Text style={styles.error}>{error || orderError}</Text> : null}
          {/* 底部胶囊组：静态渲染，无入场/布局动画——LinearTransition/FadeIn 的动画中间态在消息
              高频重渲染下会卡在旧位置，画到聊天滚动区上造成重叠；静态布局天然由 flex 让位互不重叠 */}
          <View style={styles.capsules}>
            {/* 代客派单：对齐 PC 端，只对本俱乐部语聊接待展示（canDispatchOrder），负责人不展示——
                负责人兼任接待时才可见；不能用 isAdminRole，否则负责人点进去会被服务端拒绝 */}
            {canDispatchOrder ? <LobbyCapsule icon={dispatchIcon} label="代客派单" accessibilityLabel="代客派单" onPress={() => router.push({ pathname: "/club/channel-dispatch", params: { roomId: String(room.id) } })} /> : null}
            {/* 连麦管理：有审批权限的角色（会长/语聊接待）可见可拉起审批面板，人数为当前排队长度；普通用户可见「排队中」 */}
            {canApproveMic ? <LobbyCapsule icon={micCapsuleIcon} label={`连麦管理 ${queueCount}`} accessibilityLabel="连麦管理" onPress={() => setMicManageVisible(true)} /> : permissionsReady && !isAdminRole && queueCount > 0 ? <LobbyCapsule icon={micCapsuleIcon} label={`排队中 ${queueCount}`} accessibilityLabel="排队中" onPress={() => setQueueSheetVisible(true)} /> : null}
            <LobbyCapsule icon={roomListIcon} label="房间列表" accessibilityLabel="打开房间列表" onPress={() => setRoomListVisible(true)} />
            {/* 呼叫接待：无本俱乐部接待在房且本人为普通用户时展示（进房时由服务端重判）；
                呼叫中（60s 冷却）按钮换灰色弱化图标并显示 mm:ss 递减倒计时，结束恢复可点，接待入房后消失 */}
            {reception.visible && !isAdminRole ? <LobbyCapsule icon={callReceptionIcon} mutedIcon={callReceptionCallingIcon} label={reception.calling ? (reception.countdown > 0 ? `呼叫中 ${formatCallCountdown(reception.countdown)}` : "呼叫中...") : "呼叫接待"} accessibilityLabel="呼叫接待" muted={reception.calling} onPress={reception.canCall ? reception.call : undefined} /> : null}
          </View>
          {/* 聊天面板展开时覆盖其余区域的点击捕获层：点外部收起键盘并关闭面板（与语聊房一致） */}
          {commentOpen ? <Pressable accessibilityLabel="关闭聊天面板" style={styles.commentBackdrop} onPress={dismissCommentFromOutside} /> : null}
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
                style={styles.tool}
              >
                <Image source={require("../../../../assets/gift/toolbar-gift.svg")} style={styles.giftToolIcon} />
              </Pressable>
              {/* 麦克风开关：开麦白显（产品要求开麦不变红），闭麦为带斜杠灰白图标 */}
            <Pressable accessibilityLabel={micOpen ? "关闭麦克风" : "打开麦克风"} accessibilityState={{ busy: micPending }} disabled={micPending} style={({ pressed }) => [styles.tool, { opacity: pressed || micPending ? 0.55 : 1 }]} onPress={handleToggleMic}>{micOpen ? <MicOnIcon size={20} color="#fff" /> : <MicToggleIcon size={20} color="#fff" />}</Pressable><Pressable accessibilityLabel="更多设置" style={styles.tool} onPress={() => setVoiceSettingsVisible(true)}><MoreMenuIcon size={20} color="#fff" /></Pressable>
              <Pressable disabled={seatPending} accessibilityState={{ busy: seatPending }} style={({ pressed }) => [styles.up, { opacity: pressed || seatPending ? 0.6 : 1 }]} onPress={() => {
                const seat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
                if (seat) { performSeatOperation({ type: "DOWN", micId: seat.micId }); }
                else if (queueEntry?.state === "WAIT_CONFIRM") { performSeatOperation({ type: "CONFIRM", entryId: queueEntry.entryId, offerId: queueEntry.offerId }); }
                else if (queueEntry) { performSeatOperation({ type: "CANCEL", entryId: queueEntry.entryId }); }
                else { performSeatOperation({ type: "UP" }); }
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
              setPendingMember({ userId: member.userId, nickname: member.nickname, avatar: member.headImage, avatarFrame: member.avatarFrame, roleCode: memberById.get(String(member.userId))?.roleCode });
            }}
            onExited={handleMembersSheetExited}
            onClose={() => setMembersSheetVisible(false)}
          />
          <ChannelVoiceSettingsSheet visible={voiceSettingsVisible} onClose={() => setVoiceSettingsVisible(false)} effectSettings={effectBlocking.settings} effectLoading={effectBlocking.loading} effectError={effectBlocking.error} onRetryEffects={effectBlocking.retry} onChangeEffect={effectBlocking.change} />
          {giftRoomKey && isGiftVisible && giftFeedLayout ? (
            <ChannelGiftFeedEffects
              key={`gift-effects:${giftRoomKey}`}
              bubbles={giftBubbles}
              onBubbleFinished={finishGiftBubble}
              combos={giftCombos}
              comboTop={giftComboTop}
              feedLayout={giftFeedLayout}
              panelVisible={giftPanelVisible}
              latestGiftAt={Math.max(roomGiftOrders.at(-1)?.sentAt ?? 0, pendingGiftOrders.at(-1)?.sentAt ?? 0)}
            />
          ) : null}
          {giftRoomKey && giftForeground ? (
            <RoomGiftPlayback
              entries={giftPlayback}
              mounts={blockedEffects?.mountAnimation ? [] : mounts.filter(({ id }) => !suppressedMounts.has(id))}
              blockGiftAnimation={Boolean(blockedEffects?.giftAnimation)}
              blockGiftTrajectory={Boolean(blockedEffects?.giftTrajectory)}
              onMountFinished={finishMount}
              previewEntries={giftPreview.entries}
              preparedGift={giftPreview.preparedGift ?? idleGift}
              previewedIds={giftPreview.ids}
              previewedEffectIds={giftPreview.effectIds}
              onPreviewStarted={giftPreview.markStarted}
              onPreviewEffectFinished={giftPreview.markEffectFinished}
              onPreviewFinished={giftPreview.finish}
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
      </GiftBlurTarget>
      {giftRoomKey && giftPanel && token && user && room ? (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.giftLayer]}>
          {giftPanelVisible ? <Pressable accessibilityLabel="收起频道礼物面板" style={styles.commentBackdrop} onPress={dismissGiftOptions} /> : null}
          <ChannelGiftPanel
            key={`${giftRoomKey}:${user.id}`}
            ref={giftPanelRef}
            giftOriginRef={giftOriginRef}
            roomId={String(room.id)}
            roomVersion={String(room.roomVersion)}
            sender={{ userId: String(user.id), nickname: user.nickname || "我", avatar: user.headImage }}
            micRecipients={micGiftRecipients}
            members={giftMembers}
            initialRecipient={giftPanel.recipient}
            initialRecipientOnMic={giftPanel.onMic}
            visible={giftPanelVisible}
            active={giftPanelVisible && giftForeground && !voiceSettingsVisible && !micOfferVisible}
            token={token}
            bottomInset={insets.bottom}
            blurTarget={giftBlurTarget}
            onClose={closeGiftPanel}
            onRecharge={openGiftRecharge}
            onSent={roomGifts.acceptGift}
            onPendingOrders={setPendingGiftOrders}
            onSendStart={giftPreview.start}
            onPrepare={giftPreview.prepare}
          />
        </View>
      ) : null}
      <MemberProfileCard
        blurTarget={giftBlurTarget}
        member={profileMember ? { ...profileMember, avatarFrame: memberById.get(String(profileMember.userId))?.avatarFrame !== undefined ? memberById.get(String(profileMember.userId))?.avatarFrame : profileMember.avatarFrame } : null}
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
        initialLockSeconds={passwordDialogLockSeconds}
        onSubmit={handleRoomPasswordSubmit}
        onClose={() => {
          passwordRoomRef.current = null;
          setPasswordDialogVisible(false);
          setPasswordRoom(null);
        }}
      />
      {/* 进房密码拦截输密弹窗：初始进入/切房被服务端密码拦下时自动弹出，预检通过后带密码重进（3231-122113） */}
      <ChannelRoomPasswordDialog visible={entryPasswordVisible} initialLockSeconds={entryPasswordLockSeconds} onSubmit={handleEntryPasswordSubmit} onClose={closeEntryPassword} />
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
  loadingLayout: { flex: 1 },
  loadingSeats: { flexDirection: "row", justifyContent: "space-around", paddingTop: 16, paddingHorizontal: 8 },
  loadingSeat: { alignItems: "center", gap: 4 },
  loadingTabs: { flexDirection: "row", gap: 24, marginTop: 20, marginHorizontal: 16, paddingVertical: 9 },
  loadingMessages: { flex: 1, paddingHorizontal: 16, paddingTop: 12, gap: 16 },
  loadingMessage: { flexDirection: "row", gap: 8 },
  loadingMessageBody: { flex: 1, gap: 6, paddingTop: 2 },
  loadingComposer: { flex: 1 },
  loadingToolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, paddingHorizontal: 12, paddingTop: 8 },
  newMessages: { position: "absolute", bottom: 12, alignSelf: "center", backgroundColor: "#FE1F4C", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  newMessagesText: { color: "#fff", fontSize: 12 },
  header: { height: undefined, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 44 },
  roomTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 }, clubIcon: { width: 36, height: 36, borderRadius: 18 }, titleText: { flex: 1, minWidth: 0 }, titleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { color: "#fff", fontSize: 14, lineHeight: 22, fontWeight: "500", flexShrink: 1 }, visibility: { color: "#fff", borderColor: "#fff", borderWidth: 1, borderRadius: 3, paddingHorizontal: 4, fontSize: 10, lineHeight: 14 },
  subtitle: { flexDirection: "row", alignItems: "center", gap: 6 }, subtitleText: { color: "rgba(255,255,255,0.6)", fontSize: 11, lineHeight: 16 }, subtitleDivider: { width: 1, height: 8, backgroundColor: "rgba(255,255,255,0.2)" }, navActions: { flexDirection: "row", alignItems: "center" }, navButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }, centerText: { color: "#fff" }, retry: { color: "#FE1F4C" },
  seatsContainer: { maxHeight: 260, zIndex: 2 }, seatsScroll: { flexGrow: 0, maxHeight: 260 }, seatsContent: { paddingTop: SEATS_PADDING_TOP, paddingBottom: 16 },
  // 播放区域中心对齐第一排麦位头像中心：上边距 16 + 头像容器高度 48 / 2。
  entryEffect: { position: "absolute", top: -40, left: 0, right: 0, height: 160, alignItems: "center", justifyContent: "center", zIndex: 1 }, entryEffectPlayer: { position: "absolute", width: "100%", aspectRatio: 1, alignSelf: "center" },
  entryEffectTextRow: { flexDirection: "row", alignItems: "center", maxWidth: "100%", paddingHorizontal: 24 },
  entryEffectText: { color: "#FFFFFF", fontSize: 14, lineHeight: 22 }, entryEffectGrade: { flexShrink: 1 }, entryEffectNickname: { color: "#FE1F4C", fontWeight: "600", flexShrink: 1 },
  feed: { flex: 1 },
  giftFeedRow: { paddingVertical: 3, gap: 3 },
  giftLayer: { zIndex: 20 },
  giftToolIcon: { width: 20, height: 20 },
  tabs: { flexDirection: "row", paddingHorizontal: 16, gap: 24 }, tab: { height: 32, alignItems: "center" }, tabText: { fontSize: 14, lineHeight: 22, color: "rgba(255,255,255,0.6)" }, selected: { color: "#fff", fontWeight: "500" }, underline: { position: "absolute", left: 0, bottom: 0, width: 12, height: 3, borderRadius: 2, backgroundColor: "#FE1F4C" },
  messages: { flex: 1, marginTop: 12 },
  messageInsets: { paddingHorizontal: 16 },
  // 倒序列表的尾部在屏幕顶部，内容不足一屏时将消息和公告贴到顶部。
  chatContent: { flexGrow: 1, justifyContent: "flex-end", paddingHorizontal: 16 },
  // 发单通知条目容器：无背景（订单卡片自带卡片底，与消息页签的订单消息一致，不套半透明气泡），仅保留条目间距
  noticeStack: { marginBottom: 4 },
  notice: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 4 }, noticeTitle: { color: "#FF943D", fontSize: 12, lineHeight: 18, fontWeight: "500" }, messageText: { color: "#fff", fontSize: 14, lineHeight: 22 }, noticeText: { color: "#979799", fontSize: 14, lineHeight: 22 },
  noticeSender: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }, noticeSenderAvatar: { width: 20, height: 20, borderRadius: 10 }, noticeSenderName: { color: "#fff", fontSize: 12, lineHeight: 18, flexShrink: 1 },
  message: { flexDirection: "row", gap: 8, paddingVertical: 6 }, messageAvatar: { width: 36, height: 36, borderRadius: 18 }, messageBody: { flex: 1, gap: 2 }, messageName: { flexDirection: "row", alignItems: "center", gap: 2 }, messageNameText: { flexShrink: 1, color: "#fff", fontSize: 12, lineHeight: 18 }, // 角色标签：圆角 3、内边距 1×4、Semibold 10（设计稿 L2 Tag/bold，3308-146164）
  roleTag: { borderRadius: 3, paddingHorizontal: 4, paddingVertical: 1 }, roleTagText: { fontSize: 10, lineHeight: 14, fontWeight: "600" }, bubble: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8 }, // 文字/图片气泡宽度自适应内容；订单通知卡自带卡片背景，外层不再套半透明气泡（设计稿 3308-146164）
  bubbleHug: { alignSelf: "flex-start" }, empty: { color: "rgba(255,255,255,0.6)", fontSize: 14, textAlign: "center", marginTop: 32 },
  pager: { flex: 1 }, pagerPage: { flex: 1 },
  messageImage: { width: 80, height: 73, borderRadius: 8 },
  error: { color: "#FF943D", paddingHorizontal: 16, fontSize: 12 }, capsules: { paddingHorizontal: 16, paddingVertical: 4, flexDirection: "row", gap: 8 }, capsule: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4 }, capsuleMuted: { borderColor: "rgba(255,255,255,0.25)" }, capsuleIcon: { width: 16, height: 16 }, capsuleIconWrap: { width: 16, height: 16 }, capsuleIconOverlay: { position: "absolute", left: 0, top: 0 }, capsuleIconHidden: { opacity: 0 }, capsuleText: { color: "#fff", fontSize: 12, lineHeight: 18, fontWeight: "500" }, capsuleTextMuted: { color: "rgba(255,255,255,0.25)" }, navIcon: { width: 24, height: 24 },
  commentBackdrop: StyleSheet.absoluteFill,
  toolbar: { paddingHorizontal: 16, paddingTop: 12, flexDirection: "row", alignItems: "center", gap: 8 }, composer: { flex: 1, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", justifyContent: "center", paddingHorizontal: 12 }, composerText: { color: "#979799", fontSize: 14 }, tool: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" }, up: { width: 72, height: 36, borderRadius: 18, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, upText: { color: "#fff", fontSize: 12, fontWeight: "500" },
});
