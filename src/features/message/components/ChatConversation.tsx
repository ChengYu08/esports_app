import { useQuery } from "@tanstack/react-query";
import { clientAuthApi } from "@/features/auth/client-auth.api";
import { UserNickname } from "@/features/auth/UserNickname";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { chatBubblePadding, chatBubbleResourceKey, ChatBubbleDecoration, useChatBubbleResource } from "@/features/auth/ChatBubbleBackground";
import { preloadChatBubble } from "@/features/auth/chat-bubble-preload";
import { ListAnimationRow, ListRowAnimationsEnabled, rowAnimationViewability, useAnimationRowVisibility } from "@/shared/ui/list-row-animations";
import type { UserAppearance } from "@/types/user-appearance";
import { checkChannelEntryCapacity } from "@/features/channel/channel-entry-capacity";
import { useChannelWindow } from "@/features/channel/channel-window";
import { useAuthStore } from "@esports/auth";
import type { OrderNotifyCardMessage } from "../chat-message";
import {
  Channel20Regular,
  ChevronLeft24Regular,
  ChevronRight16Regular,
  Gift24Regular,
} from "@fluentui/react-native-icons";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useNotificationNavigation } from "@/shared/navigation/notification-navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PixelRatio,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputContentSizeChangeEventData,
  type ViewToken,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmojiKeyboard, type EmojiType } from "rn-emoji-keyboard";
import { colors } from "@/shared/theme/tokens";
import { mergeOrderInvites } from "@/shared/messages/merge-order-invites";

import { GiftMessageCard } from "@/features/gift/components/GiftMessageCard";
import { GiftAnimation } from "@/features/gift/components/GiftAnimation";
import { PrivateGiftSheet, type PrivateGiftSheetHandle } from "@/features/gift/components/PrivateGiftSheet";
import { usePrivateGiftPlayback } from "@/features/gift/use-private-gift-playback";
import { useGiftPreload } from "@/features/gift/use-gift-preload";
import type { ShopGift } from "@/features/gift/gift.api";
import { groupSentGiftHolds, useSentGiftHolds } from "@/features/gift/use-sent-gift-holds";
import type { AfterSaleCardPayload } from "@/features/order/after-sale-card";
import { beginMediaPick } from "@/shared/media-picker/media-picker-session";
import { convertToJpeg, isGifImage, isGifMessageImage } from "@/shared/media-picker/image-compat";
import { showToast } from "@/shared/ui/app-toast";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { EmptyState } from "@/shared/ui/AsyncStates";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { CachedImage } from "@/shared/ui/CachedImage";
import { enterRoomFromInvite } from "@/features/voice-room/enter-room-from-invite";
import { resolveChannelInviteTarget } from "@/features/channel/channel-invite";
import { leaveActiveRoomForChannelInvite } from "@/features/channel/channel-invite-entry";
import { ChannelReceptionCard } from "./ChannelReceptionCard";
import { CsInviteCard } from "./CsInviteCard";
import { AfterSaleOrderCard, type TransferManageTarget } from "./AfterSaleOrderCard";
import { PropGrantCard } from "./PropGrantCard";
import { parsePropGrantNotification } from "../prop-grant-notification";
import { ExamNotifyCard } from "./ExamNotifyCard";
import { MarkdownMessage } from "./MarkdownMessage";
import { OrderNotifyCard } from "./OrderNotifyCard";
import { RoomOrderInviteCard } from "./RoomOrderInviteCard";
import { openChatImagePreviewSession } from "../chat-image-preview-session";
import { parseExamNotifyCard } from "../exam-notify-card";
import { touchCustomerServiceSession } from "../customer-service.api";
import { resolveConversationAvatar } from "../message-avatar";
import type { ManagedGiftMessage, ManagedMessage } from "../message-state";
import { messageStore, useMessageStore } from "../message-store";
import { useOnlineStatusPolling } from "../hooks/use-online-status-polling";
import { getConversationDisplayTitle } from "../message-title";
import {
  getSystemConversationTitle,
  isOrderAssistantConversationId,
  isPlatformNotificationConversationId,
  isSelfConversationId,
  isSystemConversationId,
  normalizeSystemConversationId,
} from "../system-conversations";

// 聊天单次发送图片数量上限（相册多选防刷屏）
const CHAT_IMAGE_MAX = 10;
// 长按文案消息弹出的操作菜单：尺寸、与气泡的间距、指向气泡的箭头宽度（三角形高取一半）
const COPY_MENU_WIDTH = 108;
const COPY_MENU_HEIGHT = 44;
const COPY_MENU_GAP = 8;
const COPY_MENU_ARROW = 12;
/** 输入框行高与最大行数：默认 44（单行 22 + 上下内边距 11），超过 4 行内部滚动 */
const COMPOSER_LINE_HEIGHT = 22;
const COMPOSER_MAX_CONTENT_HEIGHT = COMPOSER_LINE_HEIGHT * 4;

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const defaultMyAvatar = require("../../../../assets/mine/mine-avatar.png");
const chatMore = require("../../../../assets/svgs/chat-more.svg");
const chatOnline = require("../../../../assets/svgs/chat-online.svg");
const chatOffline = require("../../../../assets/svgs/chat-offline.svg");
const chatClose = require("../../../../assets/svgs/icon-close.svg");
const chatEmoji = require("../../../../assets/svgs/chat-emoji.svg");
const chatPhoto = require("../../../../assets/svgs/chat-photo.svg");
const chatSend = require("../../../../assets/svgs/chat-send.svg");
const systemNotificationAvatar = require("../../../../assets/svgs/message-system-notice.svg");
const EMPTY_MESSAGES: ManagedMessage[] = [];

type ChatListRow =
  | { key: string; kind: "time"; label: string }
  | { key: string; kind: "message"; message: ManagedMessage };

function formatMessageTimeSeparator(timestamp: number) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month}-${day} ${hours}:${minutes}`;
}

type ChatRowCacheEntry = {
  previous: ManagedMessage | null;
  rows: ChatListRow[];
};

// 行对象按消息引用缓存：store 里未变化的消息保持同一引用，对应行对象直接复用，
// 新消息到达时已挂载气泡的 props 不变，PureComponent 列表项才能跳过重渲染；
// 消息对象不可变，WeakMap 挂在消息上随 GC 回收，多实例共享也只做确定性复用
const chatRowCache = new WeakMap<ManagedMessage, ChatRowCacheEntry>();
function buildChatListRows(
  messages: ManagedMessage[],
  cache: WeakMap<ManagedMessage, ChatRowCacheEntry>,
): ChatListRow[] {
  // 倒序列表直接按新→旧构建，省掉正向拼接再整体翻转的两次数组拷贝
  const rows: ChatListRow[] = [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    const previousMessage = index > 0 ? messages[index - 1] : null;
    let entry = cache.get(message);
    if (!entry || entry.previous !== previousMessage) {
      const messageRow: ChatListRow = {
        key: message.id,
        kind: "message",
        message,
      };
      const showTime =
        !previousMessage ||
        message.sentAt - previousMessage.sentAt > 5 * 60 * 1000;
      entry = {
        previous: previousMessage,
        rows: showTime
          ? [
              {
                key: `time-${message.id}`,
                kind: "time",
                label: formatMessageTimeSeparator(message.sentAt),
              },
              messageRow,
            ]
          : [messageRow],
      };
      cache.set(message, entry);
    }
    for (let row = entry.rows.length - 1; row >= 0; row -= 1) {
      rows.push(entry.rows[row]);
    }
  }
  return rows;
}

type ChatConversationProps = {
  conversationId: string;
  title?: string;
  avatar?: string;
  clubId?: string;
  /** 仅聊天页使用：售后引导卡参数 */
  afterSale?: string;
  /** 仅聊天页使用：客服会话标记 */
  customerService?: string;
  /** 仅聊天页使用：是否从个人主页进入（影响查看主页的返回行为） */
  fromProfile?: string;
  openGiftOnEntry?: boolean;
  /** page=聊天页全屏；sheet=底部弹窗（语聊房内拉起） */
  presentation?: "page" | "sheet";
  /** 页面聚焦 / 弹窗可见时为 true，驱动已读前台状态与在线状态刷新 */
  active?: boolean;
  /** 返回按钮回调；页面模式默认 router.back() */
  onBack?: () => void;
  /** 关闭按钮回调（仅弹窗模式右上角 ×） */
  onClose?: () => void;
  /** 弹窗模式：跳转原生路由前先收起弹窗；restorable=返回后可恢复弹窗（切房为 false 不恢复） */
  onBeforeNavigate?: (restorable: boolean) => void;
  /** 弹窗模式：相册选图结束后重新拉起弹窗 */
  onAfterPickImages?: () => void;
  /** 弹窗模式：表情面板打开时注册返回键拦截（关面板吞事件），避免 Modal 的返回键直接关掉整层弹窗丢草稿 */
  backInterceptorRef?: { current: (() => boolean) | null };
};

export function ChatConversation({
  conversationId: rawConversationId,
  title,
  avatar,
  clubId,
  afterSale,
  customerService,
  fromProfile,
  openGiftOnEntry = false,
  presentation = "page",
  active = false,
  onBack,
  onClose,
  onBeforeNavigate,
  onAfterPickImages,
  backInterceptorRef,
}: ChatConversationProps) {
  const isSheet = presentation === "sheet";
  const insets = useSafeAreaInsets();
  // 窗口宽度在顶层取一次下传给气泡：避免每个气泡各自订阅尺寸/安全区，
  // 尺寸变化或转屏时 N 个订阅同时触发全量重渲染
  const { width: windowWidth } = useWindowDimensions();
  const accessToken = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const myClubId = useAuthStore((state) => state.user?.clubInfo?.id);
  const myAvatarUrl = useAuthStore((state) => state.user?.headImage);
  const myNickname = useAuthStore((state) => state.user?.nickname);
  const myBubble = useAuthStore((state) => state.user?.chatBubble);
  const [afterSaleSending, setAfterSaleSending] = useState(false);
  const [giftVisible, setGiftVisible] = useState(openGiftOnEntry);
  const [giftSource, setGiftSource] = useState<"PERSONAL_HOME" | "IM_SESSION">(openGiftOnEntry ? "PERSONAL_HOME" : "IM_SESSION");
  const giftSheetRef = useRef<PrivateGiftSheetHandle>(null);
  // 复制菜单锚定的气泡窗口坐标与消息文本。菜单用页面内浮层而非 Modal 承载：
  // Android 下 Modal(Dialog) 会抢走输入框焦点导致软键盘收起，浮层不参与焦点，
  // 键盘保持弹起时气泡坐标也不会失效
  const [copyMenu, setCopyMenu] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    text: string;
  } | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [noteVisible, setNoteVisible] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const listRef = useRef<FlatList<ChatListRow>>(null);
  const isNearBottom = useRef(true);
  const scrollFrame = useRef<number | null>(null);
  const lastNewestMessage = useRef<{ conversationId: string; id?: string } | null>(null);
  const [draggedConversationId, setDraggedConversationId] = useState<string | null>(null);
  const conversationId = normalizeSystemConversationId(String(rawConversationId || ""));
  const isPlatformNotification = isPlatformNotificationConversationId(conversationId);
  const isSelfConversation = isSelfConversationId(conversationId, userId);
  const canViewProfile = !isSystemConversationId(conversationId);
  const conversation = useMessageStore((state) =>
    state.conversations.find((item) => item.id === conversationId),
  );
  useEffect(() => {
    preloadChatBubble(myBubble);
    preloadChatBubble(conversation?.appearance?.chatBubble);
  }, [myBubble, conversation?.appearance?.chatBubble]);
  const peerProfile = useQuery({
    queryKey: ["chat-peer-appearance", accessToken, conversationId],
    queryFn: () => clientAuthApi.getUserProfile(accessToken!, conversationId),
    enabled: Boolean(accessToken && canViewProfile && /^[1-9]\d*$/.test(conversationId)),
    staleTime: 30_000,
  });
  const headerFrame = conversation?.appearance === null ? null : conversation?.appearance?.avatarFrame === undefined
    ? peerProfile.data?.appearance?.avatarFrame
    : conversation.appearance.avatarFrame;
  const headerBadges = conversation?.appearance === null ? null : conversation?.appearance?.badges === undefined
    ? peerProfile.data?.appearance?.badges
    : conversation.appearance.badges;
  const messages = useMessageStore(
    (state) => state.messagesByPeerId[conversationId] || EMPTY_MESSAGES,
  );
  const isPeerBlacklisted = useMessageStore((state) =>
    state.blacklistedUserIds.includes(conversationId),
  );
  const { giftHoldsByOrder, rememberSentGift } = useSentGiftHolds(userId, conversationId);
  const visibleMessages = useMemo(() => {
    const visible = isPeerBlacklisted ? messages.filter((message) => message.isMine) : messages;
    return groupSentGiftHolds(mergeOrderInvites(
      visible,
      (message) => message.kind === "roomOrderInvite" ? message.inviteId : undefined,
    ), giftHoldsByOrder);
  }, [giftHoldsByOrder, isPeerBlacklisted, messages]);
  const chatRows = useMemo(
    () => buildChatListRows(visibleMessages, chatRowCache),
    [visibleMessages],
  );
  const connectionState = useMessageStore((state) => state.connectionState);
  const lastError = useMessageStore((state) => state.lastError);
  const openConversation = useMessageStore((state) => state.openConversation);
  const ensureConversationHistory = useMessageStore(
    (state) => state.ensureConversationHistory,
  );
  const closeConversation = useMessageStore((state) => state.closeConversation);
  const sendText = useMessageStore((state) => state.sendText);
  const sendImage = useMessageStore((state) => state.sendImage);
  const resolveImagePreview = useMessageStore(
    (state) => state.resolveImagePreview,
  );
  const sendAfterSaleCard = useMessageStore((state) => state.sendAfterSaleCard);
  const setConversationNote = useMessageStore(
    (state) => state.setConversationNote,
  );
  const setConversationPinned = useMessageStore(
    (state) => state.setConversationPinned,
  );
  const [afterSalePayload, setAfterSalePayload] =
    useState<AfterSaleCardPayload | null>(() => {
      if (!afterSale || typeof afterSale !== "string") return null;
      try {
        return JSON.parse(afterSale) as AfterSaleCardPayload;
      } catch {
        return null;
      }
    });
  const retryMessage = useMessageStore((state) => state.retryMessage);
  const loadOlder = useMessageStore((state) => state.loadOlder);
  const historyState = useMessageStore(
    (state) => state.historyByPeerId[conversationId],
  );
  const historyLoading = historyState?.loading || false;
  // 刚进入时 openConversation 尚未创建历史记录（首帧），也要按加载中处理，避免空态文案闪现
  const historyPending =
    historyState === undefined && connectionState === "ready";
  const conversationBaseTitle = getSystemConversationTitle(
    conversationId,
    (customerService === "1" ? title : conversation?.title) ||
      title ||
      "用户聊天",
  );
  const isCustomerService =
    customerService === "1" || conversation?.isCustomerService === true;
  const conversationTitle = getConversationDisplayTitle(
    conversationId,
    conversationBaseTitle,
    conversation?.note,
  );
  const conversationAvatar = resolveConversationAvatar(
    avatar || conversation?.avatar,
    isSystemConversationId(conversationId)
      ? systemNotificationAvatar
      : defaultAvatar,
    conversationId,
  );
  const myAvatar = useMemo(
    () => (myAvatarUrl ? { uri: myAvatarUrl } : defaultMyAvatar),
    [myAvatarUrl],
  );
  // 对端在线状态优先取轮询结果（不依赖会话行是否已进列表），缺省按离线展示，
  // 避免会话还没拉到状态时整块在线信息不渲染
  const peerOnlineFromPolling = useMessageStore(
    (state) => state.peerOnlineById[conversationId],
  );
  const peerOnline = peerOnlineFromPolling ?? conversation?.isOnline === true;

  // 聊天页可见期间立即查一次并持续轮询当前对端的在线状态
  // （列表页失焦后由本页接管，只查该对端）
  useOnlineStatusPolling(
    active && !isSystemConversationId(conversationId),
    accessToken,
    conversationId,
  );

  // 前后台/覆盖与 openConversation 的 activePeerId 解耦：页面被覆盖或退后台时
  // activePeerId 仍在，但必须退出"已读"状态，否则新消息未读会被静默清零。
  const [appStateActive, setAppStateActive] = useState(
    AppState.currentState === "active",
  );
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setAppStateActive(state === "active");
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    messageStore.getState().setChatForeground(active && appStateActive);
    return () => messageStore.getState().setChatForeground(false);
  }, [active, appStateActive]);

  const isOrderAssistant = isOrderAssistantConversationId(conversationId);
  const isPinned = Boolean(conversation?.isPinned);
  // 系统会话没有输入框，加大列表底部留白，避免最后一条消息贴屏幕底不利查看
  const isSystemConversation = isSystemConversationId(conversationId);
  // 与 PC 一致，客服身份不限制私聊送礼，仍校验真实对端、本人和黑名单。
  const canSendGift = !isSheet && !!userId && /^[1-9]\d*$/.test(conversationId)
    && !isSystemConversation && !isSelfConversation && !isPeerBlacklisted;
  const giftPanelVisible = giftVisible && canSendGift && !!accessToken;
  const giftScopeKey = `${userId}:${conversationId}`;
  const { foreground: giftForeground, warmGift: idleGift } = useGiftPreload({
    active: canSendGift && active && appStateActive && !settingsVisible && !noteVisible,
    token: accessToken ?? "", shopType: "IM", scopeKey: giftScopeKey,
  });
  const [preparedGift, setPreparedGift] = useState<{ key: string; gift: ShopGift }>();
  const prepareGift = useCallback((gift?: ShopGift) => {
    setPreparedGift(gift?.mobileAnimationUrl ? { key: giftScopeKey, gift } : undefined);
  }, [giftScopeKey]);
  const dismissGift = useCallback(() => giftSheetRef.current?.dismiss(), []);
  const toggleGift = useCallback(() => {
    if (giftPanelVisible) {
      dismissGift();
    } else {
      setGiftSource("IM_SESSION");
      setGiftVisible(true);
    }
  }, [dismissGift, giftPanelVisible]);
  const closeGift = useCallback(() => setGiftVisible(false), []);
  const openGiftRecharge = useCallback(() => router.push("/star-recharge"), []);
  const deferGiftEchoes = useCallback(() => messageStore.getState().deferSentGiftEchoes(conversationId), [conversationId]);
  const { playingGift, playbackId, play, finish, updateViewableGifts } = usePrivateGiftPlayback({
    userId,
    conversationId,
    canPlay: giftForeground,
  });
  const animationRows = useAnimationRowVisibility(conversationId);
  const chatAnimationsActive = active && appStateActive;
  const warmGift = giftForeground ? (preparedGift?.key === giftScopeKey ? preparedGift.gift : idleGift) : undefined;
  const stageGift = playingGift ?? (warmGift ? { ...warmGift, id: `prepare:${warmGift.giftId}` } : undefined);
  const handleViewableItems = useCallback(({ viewableItems }: { viewableItems: ViewToken<ChatListRow>[] }) => {
    animationRows.updateVisibleRows({ viewableItems });
    updateViewableGifts(viewableItems.flatMap(({ item, isViewable }) => (
      isViewable && item.kind === "message" && item.message.kind === "gift" && !item.message.isMine
        ? [item.message.id]
        : []
    )));
  }, [animationRows, updateViewableGifts]);
  // 弹窗内 safe-area inset 在 Android Modal 下可能取不到，兜底保证输入条不贴屏幕底
  const bottomInset = isSheet
    ? Math.max(insets.bottom, 28)
    : insets.bottom;
  const scrollToLatest = useCallback(() => {
    isNearBottom.current = true;
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    // In an inverted list, the newest message is at offset zero.
    // Wait for the pending message and composer layout to be committed.
    scrollFrame.current = requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      scrollFrame.current = null;
    });
  }, []);
  const newestMessageId = visibleMessages[visibleMessages.length - 1]?.id;
  useEffect(() => {
    const previous = lastNewestMessage.current;
    lastNewestMessage.current = { conversationId, id: newestMessageId };
    if (previous?.conversationId === conversationId && previous.id && newestMessageId && previous.id !== newestMessageId && isNearBottom.current) {
      scrollToLatest();
    }
  }, [conversationId, newestMessageId, scrollToLatest]);
  const handleGiftSent = useCallback((gift?: ManagedGiftMessage) => {
    if (gift && useAuthStore.getState().accessToken === accessToken) {
      rememberSentGift(gift);
      messageStore.getState().recordSentGift(conversationId, gift);
      play(gift);
    }
    scrollToLatest();
  }, [accessToken, conversationId, play, rememberSentGift, scrollToLatest]);

  const handleSendText = useCallback(
    async (text: string) => {
      if (isSelfConversation) {
        return;
      }
      scrollToLatest();
      await sendText(conversationId, text, !isCustomerService);
      if (isCustomerService && accessToken) {
        await touchCustomerServiceSession(accessToken).catch(() => undefined);
      }
    },
    [
      accessToken,
      conversationId,
      isCustomerService,
      isSelfConversation,
      scrollToLatest,
      sendText,
    ],
  );
  const handleSendImage = useCallback(
    (imageUri: string) => {
      scrollToLatest();
      return sendImage(conversationId, imageUri, !isCustomerService);
    },
    [conversationId, isCustomerService, scrollToLatest, sendImage],
  );
  const handleRetryMessage = useCallback(
    (clientId: string) => {
      scrollToLatest();
      void retryMessage(conversationId, clientId);
    },
    [conversationId, retryMessage, scrollToLatest],
  );
  // 弹窗模式下 Modal 会盖住 push 出来的原生路由页，跳转前必须先收起弹窗；
  // restorable 标记返回语聊房后能否恢复弹窗（进入其它房间不恢复）
  const navigateWithSheetDismiss = useCallback(
    (navigate: () => void, restorable = true) => {
      if (isSheet) onBeforeNavigate?.(restorable);
      navigate();
    },
    [isSheet, onBeforeNavigate],
  );
  const openOrderDetail = useCallback((orderId: string) => {
    navigateWithSheetDismiss(() => {
      router.push({ pathname: "/order/[id]", params: { id: orderId } });
    });
  }, [navigateWithSheetDismiss]);
  const { openTransferTask: navigateToTransferTask } = useNotificationNavigation();
  const openTransferTask = useCallback((item: OrderNotifyCardMessage) => {
    if (!useAuthStore.getState().isCompanion) {
      showToast("当前账号无法查看转单任务");
      return;
    }
    navigateWithSheetDismiss(() => {
      navigateToTransferTask(item);
    });
  }, [navigateWithSheetDismiss, navigateToTransferTask]);
  const openTransferManage = useCallback((item: TransferManageTarget) => {
    if (Platform.OS === "ios") {
      showToast("请去 PC 上俱乐部后台处理");
      return;
    }
    navigateWithSheetDismiss(() => {
      router.push({ pathname: "/order/transfer-manage", params: { orderId: item.orderId, orderNo: item.orderNo } });
    });
  }, [navigateWithSheetDismiss]);
  const contactTransferBuyer = useCallback((item: OrderNotifyCardMessage) => {
    if (!item.buyerUserId) return;
    navigateWithSheetDismiss(() => {
      router.push({ pathname: "/chat/[id]", params: { id: item.buyerUserId!, title: item.buyerNickname || "老板", avatar: item.buyerHeadImage || "" } });
    });
  }, [navigateWithSheetDismiss]);
  // 考核通知「去查看」：跳订单页并直接选中考生订单 tab（考核结果通知发给考生）
  const openExamOrders = useCallback(() => {
    navigateWithSheetDismiss(() => {
      router.push({ pathname: "/order", params: { examRole: "EXAMINEE" } });
    });
  }, [navigateWithSheetDismiss]);
  // 切房后原会话不再恢复弹窗；提成 useCallback 保持引用稳定，避免击穿气泡 memo
  const handleEnterRoomInvite = useCallback(
    (roomId: string, roomVersion: string) => {
      navigateWithSheetDismiss(() => {
        void enterRoomFromInvite(roomId, roomVersion);
      }, false);
    },
    [navigateWithSheetDismiss],
  );
  // 频道大厅邀请卡：先处理在房会话（频道房免确认切、个人房确认后退），再解析频道上下文，
  // 最后带目标房间进大厅；roomId 随路由透传，进房准入（密码/满员）由大厅 preflight 流程兜住
  const handleEnterChannelInvite = useCallback(
    (clubId: string, roomId: string) => {
      void (async () => {
        try {
          const target = await resolveChannelInviteTarget(clubId, roomId);
          const token = useAuthStore.getState().accessToken;
          if (token) {
            await checkChannelEntryCapacity(clubId, target.channelId, token, roomId);
          }
          const proceed = await leaveActiveRoomForChannelInvite(roomId);
          if (!proceed) {
            return;
          }
          navigateWithSheetDismiss(() => {
            useChannelWindow.getState().open({ clubId, channelId: target.channelId, roomId });
          }, false);
        } catch (cause) {
          void useAppConfirm.getState().confirm({
            title: "无法进入频道大厅",
            message: cause instanceof Error ? cause.message : "请稍后重试",
          });
        }
      })();
    },
    [navigateWithSheetDismiss],
  );
  const openImagePreview = useCallback(
    async (message: ManagedMessage) => {
      try {
        const resolvedUri = await resolveImagePreview(message);
        // 连看列表：当前会话全部图片消息按时间序组装，点开哪张定位到哪张；
        // 其余图片滑到前后页时再按消息对象逐张下载（融云远端地址直连会 401）
        const imageMessages = visibleMessages.filter(
          (item): item is Extract<ManagedMessage, { kind: "image" }> =>
            item.kind === "image",
        );
        const index = Math.max(
          0,
          imageMessages.findIndex((item) => item.id === message.id),
        );
        // 预览是独立路由页，消息对象经内存会话带过去，不再用 URL 字符串反查
        const sessionId = openChatImagePreviewSession({
          messages: imageMessages,
          index,
          resolvedUri,
        });
        navigateWithSheetDismiss(() => {
          router.push({
            pathname: "/image-preview",
            params: { previewSessionId: sessionId },
          });
        });
      } catch (error) {
        void useAppConfirm.getState().confirm({
        title: "图片预览失败",
        message: error instanceof Error ? error.message : "融云图片下载失败",
      });
      }
    },
    [navigateWithSheetDismiss, resolveImagePreview, visibleMessages],
  );
  const openProfile = useCallback(() => {
    setSettingsVisible(false);
    if (!/^\d+$/.test(conversationId)) {
      void useAppConfirm.getState().confirm({
        title: "暂无法查看主页",
        message: "当前会话缺少主页信息，请从用户主页重新发起聊天。",
      });
      return;
    }
    const targetClubId =
      clubId ||
      conversation?.clubId ||
      (afterSalePayload?.clubId ? String(afterSalePayload.clubId) : undefined);
    const profileHref = {
      pathname: "/profile" as const,
      params: {
        ...(targetClubId ? { clubId: String(targetClubId) } : {}),
        userId: conversationId,
      },
    };
    // expo-router fork 的 StackRouter 对深层 NAVIGATE 不做弹回去重（仅栈顶同名才合并），
    // 会造成 主页→聊天→主页 无限套娃；从主页进的聊天，主页必然在栈中，
    // 用 dismissTo（POP_TO）弹回栈内已有主页；其他入口栈里没有主页，仍用 push
    if (!isSheet && fromProfile === "1") {
      navigateWithSheetDismiss(() => router.dismissTo(profileHref));
      return;
    }
    navigateWithSheetDismiss(() => router.push(profileHref));
  }, [
    afterSalePayload,
    clubId,
    conversation,
    conversationId,
    fromProfile,
    isSheet,
    navigateWithSheetDismiss,
  ]);
  // 右侧自己头像：进入自己的主页，参数与「我的」页 openHomepage 一致
  const openMyProfile = useCallback(() => {
    if (!userId) {
      return;
    }
    navigateWithSheetDismiss(() => {
      router.push({
        pathname: "/profile" as const,
        params: {
          ...(myClubId ? { clubId: String(myClubId) } : {}),
          userId: String(userId),
        },
      });
    });
  }, [myClubId, navigateWithSheetDismiss, userId]);
  // 复制并关闭菜单；浮层不抢焦点，软键盘保持原状
  const copyMenuText = useCallback(() => {
    const text = copyMenu?.text ?? "";
    setCopyMenu(null);
    Clipboard.setStringAsync(text).then(
      () => showToast("已复制"),
      () => showToast("复制失败，请重试"),
    );
  }, [copyMenu]);
  // 气泡长按时把测量到的窗口坐标挂上来，菜单浮层铺满整页定位
  const openCopyMenu = useCallback(
    (rect: { x: number; y: number; width: number; height: number }, text: string) => {
      setCopyMenu({ ...rect, text });
    },
    [],
  );
  // 返回键只关复制菜单，不退出会话
  useEffect(() => {
    if (!copyMenu) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setCopyMenu(null);
      return true;
    });
    return () => subscription.remove();
  }, [copyMenu]);
  const renderChatRow = useCallback(
    ({ item }: { item: ChatListRow }) => {
      if (item.kind === "time") {
        return (
          <View style={styles.timeSeparator}>
            <Text style={styles.timeSeparatorText}>{item.label}</Text>
          </View>
        );
      }
      if (item.message.kind === "gift") {
        return <GiftMessageCard message={item.message} />;
      }
      return (
        <ListAnimationRow visibility={animationRows} rowKey={item.key} active={chatAnimationsActive}>
          <ChatBubble
            item={item.message}
            isPlatformNotification={isPlatformNotification}
            peerAvatar={conversationAvatar}
            peerAppearance={conversation?.appearance}
            myAvatar={myAvatar}
            myUserId={userId}
            peerUserId={conversationId}
            peerName={conversation?.title || title || "用户"}
            myName={myNickname || "我"}
            windowWidth={windowWidth}
            onEnterRoomInvite={handleEnterRoomInvite}
            onEnterChannelInvite={handleEnterChannelInvite}
            onRetry={handleRetryMessage}
            onOpenProfile={canViewProfile ? openProfile : undefined}
            onOpenMyProfile={openMyProfile}
            onOpenOrder={isOrderAssistant ? openOrderDetail : undefined}
            onOpenTransferTask={isOrderAssistant ? openTransferTask : undefined}
            onOpenTransferManage={isOrderAssistant ? openTransferManage : undefined}
            onOpenAfterSaleManage={openTransferManage}
            onContactTransferBuyer={isOrderAssistant ? contactTransferBuyer : undefined}
            onOpenExamOrders={isSystemConversation ? openExamOrders : undefined}
            onPreviewImage={openImagePreview}
            onOpenCopyMenu={openCopyMenu}
          />
        </ListAnimationRow>
      );
    },
    [
      canViewProfile,
      chatAnimationsActive,
      conversation?.title,
      conversation?.appearance,
      conversationAvatar,
      conversationId,
      userId,
      handleEnterRoomInvite,
      handleEnterChannelInvite,
      handleRetryMessage,
      isOrderAssistant,
      isSystemConversation,
      isPlatformNotification,
      myAvatar,
      myNickname,
      openExamOrders,
      openImagePreview,
      openCopyMenu,
      openMyProfile,
      openOrderDetail,
      openTransferTask,
      openTransferManage,
      contactTransferBuyer,
      openProfile,
      title,
      animationRows,
      windowWidth,
    ],
  );

  useEffect(() => {
    isNearBottom.current = true;
    return () => {
      if (scrollFrame.current !== null)
        cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
    };
  }, [conversationId]);

  // onBack 由外部传入且常是内联函数（每次渲染新引用），经 ref 读取，
  // 避免它进入下方 openConversation effect 的 deps 造成 close/open 反复触发
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  // openConversation 载荷里的标题/头像/备注等随 store 与 props 漂移，经 ref 读取最新值，
  // 避免进入下方 effect 的 deps——否则会话快照/资料一到就 close+open，消息记录被清空重拉
  const openPayloadRef = useRef({
    title: conversationBaseTitle,
    avatar:
      typeof conversationAvatar === "string" ? conversationAvatar : undefined,
    clubId: clubId || conversation?.clubId,
    isCustomerService,
  });
  useEffect(() => {
    openPayloadRef.current = {
      title: conversationBaseTitle,
      avatar:
        typeof conversationAvatar === "string" ? conversationAvatar : undefined,
      clubId: clubId || conversation?.clubId,
      isCustomerService,
    };
  });

  // 会话的生命周期只跟路由参数绑定：id/登录态变化才 open/close，
  // 连接状态与资料字段的变化由下方 effect 单独兜底，不再整段重跑
  useEffect(() => {
    if (isSelfConversation) {
      if (isSheet) {
        onBackRef.current?.();
      } else {
        router.back();
      }
      return () => closeConversation(conversationId);
    }
    if (accessToken && conversationId) {
      const payload = openPayloadRef.current;
      void openConversation({
        id: conversationId,
        title: payload.title,
        avatar: payload.avatar,
        clubId: payload.clubId,
        ...(payload.isCustomerService ? { isCustomerService: true } : {}),
      });
    }
    return () => closeConversation(conversationId);
  }, [
    accessToken,
    closeConversation,
    conversationId,
    isSelfConversation,
    isSheet,
    openConversation,
  ]);

  // 进入聊天页时 IM 停在未启动/错误态（后台唤醒后自动重连已耗尽、或首连尚未触发）：
  // 先清退避计数再主动触发一次幂等重连，避免用户停在聊天页永远等不到恢复
  useEffect(() => {
    if (!accessToken || !conversationId || isSelfConversation) return;
    const state = messageStore.getState();
    if (state.connectionState !== "idle" && state.connectionState !== "error") {
      return;
    }
    state.resetReconnectBackoff();
    void state.refreshConversations(accessToken);
  }, [accessToken, conversationId, isSelfConversation]);

  // 进入聊天页时 IM 尚未 ready：openConversation 只记账不拉历史，
  // 连接就绪后在这里补开一次；ensureConversationHistory 内部按历史记录存在性判重，
  // 嵌套打开同一会话的各层共用一次拉取，不重复请求。
  useEffect(() => {
    if (connectionState !== "ready" || isSelfConversation) return;
    if (!accessToken || !conversationId) return;
    void ensureConversationHistory(conversationId);
  }, [
    accessToken,
    connectionState,
    conversationId,
    ensureConversationHistory,
    isSelfConversation,
  ]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // Native content anchoring can emit a scroll before our requested scroll runs.
      if (scrollFrame.current !== null) return;
      isNearBottom.current = event.nativeEvent.contentOffset.y <= 48;
    },
    [],
  );

  const handleLoadOlder = useCallback(() => {
    if (!historyLoading) void loadOlder(conversationId);
  }, [conversationId, historyLoading, loadOlder]);

  const handleScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setDraggedConversationId(conversationId);
      if (scrollFrame.current !== null)
        cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
      isNearBottom.current = event.nativeEvent.contentOffset.y <= 48;
    },
    [conversationId],
  );

  // iOS：设置弹窗的原生 Modal 退场完成前立刻挂备注弹窗会触发原生呈现竞争导致页面卡死，
  // 先收设置弹窗，等 BottomSheet 的 onExited 下一帧再挂备注
  const pendingNoteEditorRef = useRef(false);
  const openNoteEditor = () => {
    setNoteDraft(conversation?.note || "");
    setSettingsVisible(false);
    if (Platform.OS === "ios") {
      pendingNoteEditorRef.current = true;
      return;
    }
    setNoteVisible(true);
  };

  const saveNote = () => {
    setConversationNote(conversationId, noteDraft.trim());
    setNoteVisible(false);
  };

  // 弹窗模式：头部返回也要先问表情面板拦截器（面板开着只收面板，避免误关整层丢草稿）
  const handleBack = isSheet
    ? () => {
        if (backInterceptorRef?.current?.()) return;
        onBack?.();
      }
    : () => router.back();

  if (isSelfConversation) return null;

  const header = (
    <View
      style={[
        styles.header,
        isSheet ? styles.headerSheet : { paddingTop: insets.top },
      ]}
    >
      <View
        style={[
          styles.headerRow,
          isSheet && styles.headerRowSheet,
          !isSheet && styles.headerRowPage,
        ]}
      >
        <Pressable
          accessibilityLabel="返回"
          accessibilityRole="button"
          hitSlop={8}
          onPress={handleBack}
          style={styles.headerButton}
        >
          <ChevronLeft24Regular
            color="#1A1A1A"
            width={24}
            height={24}
            style={styles.headerIcon}
          />
        </Pressable>
        <View style={styles.identity}>
          <Pressable
            accessibilityLabel="查看用户主页"
            accessibilityRole="button"
            disabled={!canViewProfile}
            hitSlop={8}
            onPress={openProfile}
          >
            <UserAvatar userId={conversationId} frame={headerFrame} source={conversationAvatar} size={32} imageStyle={styles.headerAvatar} />
          </Pressable>
          <View style={styles.headerIdentityText}>
          <View style={styles.headerNameRow}>
          <UserNickname userId={canViewProfile && !conversation?.note ? conversationId : undefined} numberOfLines={1} style={styles.name}>{conversationTitle}</UserNickname>
          {!isSystemConversationId(conversationId) ? (
            <View style={styles.onlineStatus}>
              <Image
                source={peerOnline ? chatOnline : chatOffline}
                style={styles.onlineIcon}
              />
              <Text
                style={[styles.onlineText, !peerOnline && styles.offlineText]}
              >
                {peerOnline ? "在线中" : "离线"}
              </Text>
            </View>
          ) : null}
          </View>
          {canViewProfile ? <SessionUserBadges userId={conversationId} badges={headerBadges} height={10} /> : null}
          </View>
        </View>
        <Pressable
          accessibilityLabel="更多功能"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setSettingsVisible(true)}
          style={[styles.headerButton, !isSheet && styles.headerMoreButton]}
        >
          <Image
            source={chatMore}
            style={[styles.headerIcon, !isSheet && styles.headerMoreIcon]}
          />
        </Pressable>
        {isSheet ? (
          <Pressable
            accessibilityLabel="关闭聊天"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onClose}
            style={styles.headerButton}
          >
            <Image source={chatClose} style={styles.headerCloseIcon} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  // 复制菜单定位：挂在气泡正上方并留出箭头和间距，水平居中对齐气泡；顶部放不下就翻到气泡下方
  const copyMenuLeft = copyMenu
    ? Math.min(
        Math.max(copyMenu.x + copyMenu.width / 2 - COPY_MENU_WIDTH / 2, 12),
        windowWidth - COPY_MENU_WIDTH - 12,
      )
    : 0;
  const copyMenuAbove = copyMenu
    ? copyMenu.y - COPY_MENU_HEIGHT - COPY_MENU_ARROW / 2 - COPY_MENU_GAP
      >= insets.top + 8
    : true;
  const copyMenuTop = copyMenu
    ? copyMenuAbove
      ? copyMenu.y - COPY_MENU_HEIGHT - COPY_MENU_ARROW / 2 - COPY_MENU_GAP
      : copyMenu.y + copyMenu.height + COPY_MENU_ARROW / 2 + COPY_MENU_GAP
    : 0;
  // 箭头对准气泡中心，同时夹在菜单圆角内侧，避免压到边角
  const copyMenuArrowLeft = copyMenu
    ? Math.min(
        Math.max(copyMenu.x + copyMenu.width / 2 - copyMenuLeft - COPY_MENU_ARROW / 2, 14),
        COPY_MENU_WIDTH - COPY_MENU_ARROW - 14,
      )
    : 0;
  const copyMenuArrowTop = copyMenuAbove
    ? copyMenuTop + COPY_MENU_HEIGHT
    : copyMenuTop - COPY_MENU_ARROW / 2;

  const body = (
    <View
      style={[
        styles.screen,
        isSheet ? styles.screenSheet : null,
      ]}
    >
      <ListRowAnimationsEnabled.Provider value={chatAnimationsActive}>{header}</ListRowAnimationsEnabled.Provider>
      <View style={styles.messageArea}>
        <FlatList
          key={conversationId}
          ref={listRef}
          inverted
          contentContainerStyle={[
            styles.messageList,
            isSystemConversation && styles.messageListSystem,
          ]}
          data={chatRows}
          keyExtractor={(item) => item.key}
          ListEmptyComponent={
            isOrderAssistant ? (
              historyLoading || historyPending ? (
                <View style={styles.orderAssistantLoading}>
                  <ActivityIndicator color="#FE1F4C" />
                </View>
              ) : (
                <EmptyState
                  message="暂无订单消息"
                  style={styles.orderAssistantEmpty}
                />
              )
            ) : null
          }
          renderItem={renderChatRow}
          showsVerticalScrollIndicator={false}
          // 键盘弹起时若保持默认 never，列表会在捕获阶段吞掉触摸（只用来收键盘），
          // 气泡的长按/点击都收不到；handled 让子级处理后不再收键盘
          keyboardShouldPersistTaps="handled"
          // 聊天行大多带图，收窄挂载窗口可减少同时挂载、同时解码的图片数量
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={7}
          maintainVisibleContentPosition={draggedConversationId === conversationId ? { minIndexForVisible: 0 } : undefined}
          onEndReached={handleLoadOlder}
          onEndReachedThreshold={0.2}
          onScroll={handleScroll}
          onScrollBeginDrag={handleScrollBeginDrag}
          scrollEventThrottle={16}
          onViewableItemsChanged={handleViewableItems}
          viewabilityConfig={rowAnimationViewability}
        />
        {giftPanelVisible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="收起礼物选项"
            onPress={dismissGift}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {giftForeground && stageGift ? (
          <GiftAnimation gift={stageGift} active={Boolean(playingGift)} playbackId={playbackId} onFinished={finish} />
        ) : null}
      </View>
      {afterSalePayload ? (
        <View style={styles.afterSaleGuide}>
          <View style={styles.afterSaleGuideCopy}>
            <Text style={styles.afterSaleGuideTitle}>
              发送订单信息给售后客服
            </Text>
            <Text
              numberOfLines={1}
              style={styles.afterSaleGuideSub}
            >{`订单服务不满意，申请售后～ · 订单 ${afterSalePayload.orderNo || afterSalePayload.orderId}`}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={afterSaleSending}
            onPress={async () => {
              setAfterSaleSending(true);
              const sent = await sendAfterSaleCard(
                conversationId,
                afterSalePayload,
              );
              setAfterSaleSending(false);
              if (sent) {
                scrollToLatest();
                setAfterSalePayload(null);
              }
            }}
          >
            <Text
              style={[
                styles.afterSaleGuideButton,
                afterSaleSending && styles.afterSaleGuideButtonDisabled,
              ]}
            >
              {afterSaleSending ? "发送中..." : "点击发送"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel="关闭售后引导"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setAfterSalePayload(null)}
            style={styles.afterSaleGuideClose}
          >
            <Text style={styles.afterSaleGuideCloseText}>×</Text>
          </Pressable>
        </View>
      ) : null}
      {lastError && connectionState !== "ready" ? (
        <Text style={styles.errorBanner}>{lastError}</Text>
      ) : null}

      {canSendGift && accessToken && userId ? (
        <View pointerEvents="box-none" style={styles.giftPanel}>
          <PrivateGiftSheet
            key={`${userId}:${conversationId}`}
            ref={giftSheetRef}
            visible={giftPanelVisible}
            active={giftForeground}
            token={accessToken}
            senderId={userId}
            senderName={myNickname || "我"}
            receiverId={conversationId}
            receiverName={conversationBaseTitle}
            source={giftSource}
            bottomInset={bottomInset}
            onClose={closeGift}
            onRecharge={openGiftRecharge}
            onSent={handleGiftSent}
            onHoldOrderStart={deferGiftEchoes}
            onPrepare={prepareGift}
          />
        </View>
      ) : null}
      {!isSystemConversation ? (
        <ChatComposer
          variant={presentation}
          bottomInset={bottomInset}
          backInterceptorRef={backInterceptorRef}
          onSendText={handleSendText}
          onSendImage={handleSendImage}
          onBeforeNavigate={navigateWithSheetDismiss}
          onAfterPickImages={onAfterPickImages}
          onOpenGift={canSendGift && accessToken ? toggleGift : undefined}
        />
      ) : null}
      {/* 复制菜单浮层：页面内绝对定位而非 Modal，避免抢焦点收起软键盘 */}
      {copyMenu ? (
        <View style={[StyleSheet.absoluteFill, styles.copyMenuLayer]}>
          <Pressable
            accessibilityLabel="关闭消息菜单"
            onPress={() => setCopyMenu(null)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.copyMenu,
              {
                left: copyMenuLeft,
                top: copyMenuTop,
                width: COPY_MENU_WIDTH,
                height: COPY_MENU_HEIGHT,
              },
            ]}
          >
            <Pressable
              accessibilityLabel="复制消息内容"
              accessibilityRole="button"
              onPress={copyMenuText}
              style={styles.copyMenuItem}
            >
              <Text style={styles.copyMenuText}>复制</Text>
            </Pressable>
          </View>
          <View
            style={[
              styles.copyMenuArrow,
              copyMenuAbove ? styles.copyMenuArrowDown : styles.copyMenuArrowUp,
              { left: copyMenuLeft + copyMenuArrowLeft, top: copyMenuArrowTop },
            ]}
          />
        </View>
      ) : null}
      <BottomSheet
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        onExited={() => {
          if (pendingNoteEditorRef.current) {
            pendingNoteEditorRef.current = false;
            setNoteVisible(true);
          }
        }}
        scrollable
        contentStyle={[
          styles.settingsSheet,
          { paddingBottom: Math.max(insets.bottom, 20) },
        ]}
      >
        <View onStartShouldSetResponder={() => true}>
          <View style={styles.sheetTitleRow}>
            <Text style={styles.sheetTitle}>消息设置</Text>
            <Pressable
              accessibilityLabel="关闭消息设置"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setSettingsVisible(false)}
              style={styles.sheetClose}
            >
              <Text style={styles.sheetCloseText}>×</Text>
            </Pressable>
          </View>
          <View style={styles.sheetOptions}>
            <View style={styles.sheetOption}>
              <Text style={styles.sheetOptionText}>置顶对话</Text>
              <Pressable
                accessibilityLabel="置顶对话"
                accessibilityRole="switch"
                accessibilityState={{ checked: isPinned }}
                onPress={() => {
                  void setConversationPinned(conversationId, !isPinned);
                }}
                style={[styles.switch, isPinned && styles.switchActive]}
              >
                <View
                  style={[
                    styles.switchKnob,
                    isPinned && styles.switchKnobActive,
                  ]}
                />
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={openNoteEditor}
              style={styles.sheetOption}
            >
              <Text style={styles.sheetOptionText}>备注</Text>
              <View style={styles.sheetOptionRight}>
                {conversation?.note ? (
                  <Text numberOfLines={1} style={styles.sheetNote}>
                    {conversation.note}
                  </Text>
                ) : null}
                <ChevronRight16Regular
                  color="#0A0A0A"
                  width={16}
                  height={16}
                  style={styles.sheetArrow}
                />
              </View>
            </Pressable>
            {canViewProfile ? (
              <Pressable
                accessibilityRole="button"
                onPress={openProfile}
                style={styles.sheetOption}
              >
                <Text style={styles.sheetOptionText}>查看个人主页</Text>
                <ChevronRight16Regular
                  color="#0A0A0A"
                  width={16}
                  height={16}
                  style={styles.sheetArrow}
                />
              </Pressable>
            ) : null}
          </View>
        </View>
      </BottomSheet>
      <Modal
        animationType="fade"
        transparent
        visible={noteVisible}
        onRequestClose={() => setNoteVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalKeyboard}
        >
          <Pressable
            style={[
              styles.noteBackdrop,
              {
                paddingTop: insets.top + 24,
                paddingBottom: insets.bottom + 24,
              },
            ]}
            onPress={() => setNoteVisible(false)}
          >
            <View
              onStartShouldSetResponder={() => true}
              style={styles.noteDialog}
            >
              <Text style={styles.noteTitle}>备注</Text>
              <TextInput
                autoFocus
                maxLength={30}
                onChangeText={setNoteDraft}
                placeholder="请输入备注"
                placeholderTextColor="#CCCCCC"
                cursorColor="#FE1F4C"
                style={styles.noteInput}
                value={noteDraft}
              />
              <View style={styles.noteActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setNoteVisible(false)}
                  style={styles.noteCancel}
                >
                  <Text style={styles.noteCancelText}>取消</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={saveNote}
                  style={styles.noteConfirm}
                >
                  <Text style={styles.noteConfirmText}>保存</Text>
                </Pressable>
              </View>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );

  if (isSheet) return body;

  return (
    <KeyboardAvoidingView
      enabled={!giftPanelVisible}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={0}
      style={styles.screen}
    >
      {body}
    </KeyboardAvoidingView>
  );
}

const ChatComposer = memo(function ChatComposer({
  variant,
  bottomInset,
  backInterceptorRef,
  onSendText,
  onSendImage,
  onBeforeNavigate,
  onAfterPickImages,
  onOpenGift,
}: {
  variant: "page" | "sheet";
  bottomInset: number;
  /** 弹窗模式：表情面板打开时注册返回键拦截 */
  backInterceptorRef?: { current: (() => boolean) | null };
  onSendText: (text: string) => Promise<void>;
  onSendImage: (imageUri: string) => Promise<void>;
  onBeforeNavigate?: (navigate: () => void) => void;
  onAfterPickImages?: () => void;
  onOpenGift?: () => void;
}) {
  const isSheet = variant === "sheet";
  const useCompactComposer = isSheet || Boolean(onOpenGift);
  const [draft, setDraft] = useState("");
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [imageSending, setImageSending] = useState(false);
  // 输入区内容高度（不含内边距）：单行 22，随输入行数增高，封顶 4 行后内部滚动
  const [inputContentHeight, setInputContentHeight] = useState(
    COMPOSER_LINE_HEIGHT,
  );
  const handleInputContentSizeChange = (
    event: NativeSyntheticEvent<TextInputContentSizeChangeEventData>,
  ) => {
    const nextHeight = Math.min(
      Math.max(event.nativeEvent.contentSize.height, COMPOSER_LINE_HEIGHT),
      COMPOSER_MAX_CONTENT_HEIGHT,
    );
    setInputContentHeight(nextHeight);
  };

  // 键盘弹出时撤掉输入栏下方的安全区留白。
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    if (useCompactComposer) {
      const showSubscription = Keyboard.addListener("keyboardDidShow", () => {
        setKeyboardVisible(true);
      });
      const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
        setKeyboardVisible(false);
      });
      return () => {
        showSubscription.remove();
        hideSubscription.remove();
      };
    }
  }, [useCompactComposer]);

  useEffect(() => {
    if (!isSheet && emojiPickerOpen && Platform.OS === "android") {
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          setEmojiPickerOpen(false);
          return true;
        },
      );
      return () => subscription.remove();
    }
  }, [emojiPickerOpen, isSheet]);

  // 弹窗模式：表情面板开着时按返回键应只收面板；Modal 会拦走全局 BackHandler，
  // 这里把拦截器挂到上层（ChatSheet 的 onRequestClose）去处理
  useEffect(() => {
    if (!isSheet || !emojiPickerOpen) return;
    const ref = backInterceptorRef;
    if (!ref) return;
    ref.current = () => {
      setEmojiPickerOpen(false);
      return true;
    };
    return () => {
      ref.current = null;
    };
  }, [backInterceptorRef, emojiPickerOpen, isSheet]);

  // 对齐微信：选中 emoji 只追加草稿，面板保持展开可连续选择
  const selectEmoji = useCallback((emoji: EmojiType) => {
    setDraft((current) => `${current}${emoji.emoji}`);
  }, []);

  const sendMessage = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setInputContentHeight(COMPOSER_LINE_HEIGHT);
    await onSendText(text);
  };

  function showGifts() {
    Keyboard.dismiss();
    setEmojiPickerOpen(false);
    onOpenGift?.();
  }

  const pickImage = async () => {
    if (imageSending) return;
    setEmojiPickerOpen(false);
    // 相册选择页内部处理权限，选图结果经会话桥接回传；上限 10 张防止刷屏
    const pickPending = beginMediaPick();
    // 弹窗模式下选图页是路由页，必须先收起弹窗；选图结束回到弹窗再发送
    onBeforeNavigate?.(() => {
      router.push({
        pathname: "/media-picker",
        params: { max: String(CHAT_IMAGE_MAX) },
      });
    });
    const picked = await pickPending;
    // 无论选没选都要先恢复弹窗，取消选图也不能让弹窗消失
    onAfterPickImages?.();
    if (!picked?.length) return;

    setImageSending(true);
    let failed = 0;
    try {
      // 逐张发送保持顺序；静态图重编码为 JPEG 并把最长边压到 1080（与融云默认压缩后的尺寸一致，
      // 避免原图上传过大的文件）。GIF 重编码会丢动画，原样发送
      for (const uri of picked) {
        try {
          const sendUri = isGifImage(uri) ? uri : await convertToJpeg(uri, 0.85, 1080);
          await onSendImage(sendUri);
        } catch {
          failed += 1;
        }
      }
    } finally {
      setImageSending(false);
    }
    if (failed > 0) {
      showToast(`${failed}张图片发送失败，请重试`);
    }
  };

  const emojiPanel = emojiPickerOpen ? (
    <View style={[styles.emojiPanel, { height: 340 + bottomInset + 10 }]}>
      <EmojiKeyboard
        categoryPosition="bottom"
        disableSafeArea
        enableRecentlyUsed
        hideHeader
        onEmojiSelected={selectEmoji}
        styles={{
          container: {
            paddingBottom: bottomInset + 10,
            borderRadius: 0,
            elevation: 0,
            shadowOpacity: 0,
          },
        }}
        theme={{
          container: "#FFFFFF",
          header: "#333333",
          category: { icon: "#999999", iconActive: "#FE1F4C" },
        }}
      />
    </View>
  ) : null;

  if (useCompactComposer) {
    // 底部操作区规范：安全区之外再留 16pt 正常间距，输入条不贴屏幕底
    const composerPaddingBottom = emojiPickerOpen || keyboardVisible
      ? 12
      : bottomInset + 16;
    return (
      <View
        style={[
          styles.composer,
          styles.composerSheet,
          onOpenGift && styles.giftComposer,
          { paddingBottom: composerPaddingBottom },
        ]}
      >
        <View style={onOpenGift ? styles.giftComposerRow : undefined}>
          <View style={[styles.composerSheetBar, onOpenGift && styles.giftComposerBar]}>
            <View style={styles.inputWrapSheet}>
              <TextInput
                accessibilityLabel="输入消息"
                multiline
                onContentSizeChange={handleInputContentSizeChange}
                onChangeText={setDraft}
                onFocus={() => setEmojiPickerOpen(false)}
                onSubmitEditing={sendMessage}
                placeholder="发个消息吧～"
                placeholderTextColor={onOpenGift ? "#999999" : "#CCCCCC"}
                returnKeyType="send"
                cursorColor="#FE1F4C"
                style={[styles.input, { height: inputContentHeight }]}
                submitBehavior="submit"
                value={draft}
              />
            </View>
            <Pressable
              accessibilityLabel="图片"
              accessibilityRole="button"
              disabled={imageSending}
              hitSlop={8}
              onPress={pickImage}
              style={[
                styles.toolButton,
                styles.toolButtonSheet,
                imageSending && styles.toolButtonDisabled,
              ]}
            >
              <Image source={chatPhoto} style={styles.toolIcon} />
            </Pressable>
            <Pressable
              accessibilityLabel="表情"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                Keyboard.dismiss();
                setEmojiPickerOpen((current) => !current);
              }}
              style={[styles.toolButton, styles.toolButtonSheet]}
            >
              <Image source={chatEmoji} style={styles.toolIcon} />
            </Pressable>
            {draft.trim() ? (
              <Pressable
                accessibilityLabel="发送消息"
                accessibilityRole="button"
                onPress={sendMessage}
                style={[styles.sendButton, styles.sendButtonSheet]}
              >
                <Text style={styles.sendText}>发送</Text>
                <Image source={chatSend} style={styles.sendIcon} />
              </Pressable>
            ) : null}
          </View>
          {onOpenGift ? (
            <Pressable accessibilityLabel="送礼" accessibilityRole="button" onPress={showGifts} style={styles.giftButton}>
              <Gift24Regular color={colors.surface} />
            </Pressable>
          ) : null}
        </View>
        {emojiPanel}
      </View>
    );
  }

  return (
    <>
      <View
        style={[
          styles.composer,
          // 底部操作区规范：安全区之外再留 16pt 正常间距，输入框不贴屏幕底
          { paddingBottom: emojiPickerOpen ? 12 : bottomInset + 16 },
        ]}
      >
        <View style={styles.inputWrapPage}>
          <TextInput
            accessibilityLabel="输入消息"
            multiline
            onContentSizeChange={handleInputContentSizeChange}
            onChangeText={setDraft}
            onFocus={() => setEmojiPickerOpen(false)}
            placeholder="输入消息"
            placeholderTextColor="#CCCCCC"
            cursorColor="#FE1F4C"
            style={[styles.input, { height: inputContentHeight }]}
            value={draft}
          />
        </View>
        <View style={styles.composerActions}>
          <View style={styles.toolButtons}>
            <Pressable
              accessibilityLabel="表情"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                Keyboard.dismiss();
                setEmojiPickerOpen((current) => !current);
              }}
              style={styles.toolButton}
            >
              <Image source={chatEmoji} style={styles.toolIcon} />
            </Pressable>
            <Pressable
              accessibilityLabel="图片"
              accessibilityRole="button"
              disabled={imageSending}
              hitSlop={8}
              onPress={() => void pickImage()}
              style={[
                styles.toolButton,
                imageSending && styles.toolButtonDisabled,
              ]}
            >
              <Image source={chatPhoto} style={styles.toolIcon} />
            </Pressable>
          </View>
          <Pressable
            accessibilityLabel="发送消息"
            accessibilityRole="button"
            disabled={!draft.trim()}
            onPress={() => void sendMessage()}
            style={[
              styles.sendButton,
              !draft.trim() && styles.sendButtonDisabled,
            ]}
          >
            <Text style={styles.sendText}>发送</Text>
            <Image source={chatSend} style={styles.sendIcon} />
          </Pressable>
        </View>
      </View>
      {/* 表情面板参与页面布局，打开时与系统键盘一样顶起输入框和消息列表 */}
      {emojiPanel}
    </>
  );
});

const ChatBubble = memo(function ChatBubble({
  item,
  isPlatformNotification,
  peerAvatar,
  peerAppearance,
  myAvatar,
  myUserId,
  peerUserId,
  peerName,
  myName,
  windowWidth,
  onEnterRoomInvite,
  onEnterChannelInvite,
  onRetry,
  onOpenProfile,
  onOpenMyProfile,
  onOpenOrder,
  onOpenTransferTask,
  onOpenTransferManage,
  onOpenAfterSaleManage,
  onContactTransferBuyer,
  onOpenExamOrders,
  onPreviewImage,
  onOpenCopyMenu,
}: {
  item: Exclude<ManagedMessage, { kind: "gift" }>;
  isPlatformNotification: boolean;
  peerAvatar: string | number;
  peerAppearance?: UserAppearance | null;
  myAvatar: { uri: string } | number;
  myUserId?: string;
  peerUserId?: string;
  peerName: string;
  myName: string;
  /** 窗口宽度：气泡/图片尺寸与复制菜单定位用，由父层订阅下传 */
  windowWidth: number;
  onEnterRoomInvite: (roomId: string, roomVersion: string) => void;
  onEnterChannelInvite: (clubId: string, roomId: string) => void;
  onRetry: (clientId: string) => void;
  onOpenProfile?: () => void;
  onOpenMyProfile?: () => void;
  onOpenOrder?: (orderId: string) => void;
  onOpenTransferTask?: (item: OrderNotifyCardMessage) => void;
  onOpenTransferManage?: (item: TransferManageTarget) => void;
  onOpenAfterSaleManage?: (item: TransferManageTarget) => void;
  onContactTransferBuyer?: (item: OrderNotifyCardMessage) => void;
  onOpenExamOrders?: () => void;
  onPreviewImage: (message: ManagedMessage) => void;
  /** 长按文案消息：上报气泡窗口坐标与文本，由父层浮层挂复制菜单 */
  onOpenCopyMenu: (
    rect: { x: number; y: number; width: number; height: number },
    text: string,
  ) => void;
}) {
  const bubbleRef = useRef<View | null>(null);
  const bubbleResource = useChatBubbleResource(item.isMine ? myUserId : peerUserId, item.isMine ? undefined : peerAppearance?.chatBubble);
  const bubbleUri = chatBubbleResourceKey(bubbleResource);
  const [loadedBubbleUri, setLoadedBubbleUri] = useState<string | null>(null);
  const bubbleTextColor = loadedBubbleUri === bubbleUri && bubbleUri ? bubbleResource?.fontColor?.trim() || undefined : undefined;
  const copyableText = item.kind === "text" ? item.text : "";
  // 长按文案消息：测出气泡窗口坐标交给父层浮层挂菜单。
  // 浮层不抢输入框焦点，软键盘保持弹起，坐标直接测直接用，无需先收键盘
  const openCopyMenu = useCallback(() => {
    bubbleRef.current?.measureInWindow((x, y, width, height) => {
      onOpenCopyMenu({ x, y, width, height }, copyableText);
    });
  }, [copyableText, onOpenCopyMenu]);
  const knownRatio = item.kind === "image" ? item.imageAspectRatio : undefined;
  const [loadedRatio, setLoadedRatio] = useState<number | null>(null);
  // 消息自带宽高比优先用于首帧，避免先按 1:1 排版、解码后再回弹（每张图多一次布局和一次解码）
  const imageRatio = loadedRatio ?? knownRatio ?? 1;
  const targetImageWidth = item.isMine ? 120 : 160;
  const imageWidth = Math.min(targetImageWidth, windowWidth * 0.58);
  const imageHeight = imageWidth / imageRatio;
  // GIF 不走融云缩略图（静态 JPEG 会丢动画）：本地原文件按魔数识别，远端 URL 是
  // OSS 上的原图（发送时保留真实扩展名），直接用 imageUrl，图片库按气泡尺寸解码播放
  const isGifMessage = item.kind === "image" && isGifMessageImage(item.imageUrl);
  // 技能考核平台通知：按标题识别，命中后渲染设计稿卡片（未通过附「去查看」按钮）
  const examNotify = item.kind === "markdown" ? parseExamNotifyCard(item.text) : null;
  const propGrant = isPlatformNotification && item.kind === "markdown" ? parsePropGrantNotification(item.text) : null;
  // 缩略图宽度不足以铺满气泡的物理像素时会被放大发虚，这种消息继续用原图（解码尺寸由图片库按气泡缩小）
  const isThumbnailSharpEnough = item.kind === "image"
    && !isGifMessage
    && !!item.thumbnailUri
    && (item.thumbnailWidth ?? 0) >= imageWidth * PixelRatio.get();
  const bubbleImageUri = item.kind === "image"
    ? (isGifMessage ? item.imageUrl : (isThumbnailSharpEnough ? item.thumbnailUri! : item.imageUrl))
    : "";
  // 大图/GIF 下载解码完成前显示同尺寸灰底转圈占位，避免空白直接跳变成图；
  // 图片地址变化时在渲染期重置加载态（React 官方推荐写法，避免 effect 内 setState）
  const [imageLoading, setImageLoading] = useState(true);
  const [loadedUri, setLoadedUri] = useState(bubbleImageUri);
  if (loadedUri !== bubbleImageUri) {
    setLoadedUri(bubbleImageUri);
    setImageLoading(true);
  }

  return (
    <View
      style={[
        styles.bubbleRow,
        item.isMine && styles.mineRow,
        (item.kind === "orderNotify" || item.kind === "csInvite" || item.kind === "channelReceptionCall" || examNotify || propGrant) &&
          !item.isMine &&
          styles.orderNotifyMessageRow,
        isPlatformNotification && styles.platformNotificationRow,
      ]}
    >
      {!item.isMine && (
        <Pressable
          accessibilityLabel="查看用户主页"
          accessibilityRole="button"
          disabled={!onOpenProfile}
          hitSlop={6}
          onPress={onOpenProfile}
        >
          <UserAvatar userId={peerUserId} frame={peerAppearance?.avatarFrame} source={peerAvatar} size={36} imageStyle={styles.messageAvatar} />
        </Pressable>
      )}
      <View
        ref={bubbleRef}
        style={[
          styles.bubble,
          item.isMine ? styles.mineBubble : styles.theirBubble,
          item.kind === "image" && styles.imageBubble,
          (item.kind === "roomInvite" || item.kind === "channelInvite") && styles.roomInviteBubble,
          (item.kind === "orderNotify" || item.kind === "csInvite" || item.kind === "channelReceptionCall" || item.kind === "roomOrderInvite") &&
            styles.orderNotifyBubble,
          (examNotify || propGrant) && styles.examNotifyBubble,
          (item.kind === "csInvite" || item.kind === "channelReceptionCall") && {
            maxWidth: Math.round(windowWidth * 0.68),
          },
          isPlatformNotification && item.kind !== "image" && styles.platformNotificationBubble,
          !isPlatformNotification && item.kind === "text" && bubbleUri ? chatBubblePadding : undefined,
          !isPlatformNotification && item.kind === "text" && bubbleUri && loadedBubbleUri === bubbleUri ? styles.customBubbleBackground : undefined,
          !isPlatformNotification && item.kind === "text" && bubbleUri ? styles.customBubbleInset : undefined,
        ]}
      >
        {!isPlatformNotification && item.kind === "text" && bubbleUri && bubbleResource ? <ChatBubbleDecoration key={bubbleUri} bubble={bubbleResource} onLoaded={setLoadedBubbleUri} onLoadError={(uri) => { setLoadedBubbleUri((current) => current === uri ? null : current); }} /> : null}
        {item.kind === "image" ? (
          <Pressable
            accessibilityLabel="预览聊天图片"
            onPress={() => onPreviewImage(item)}
          >
            <CachedImage
              contentFit="contain"
              // 缩略图够清晰才用，省下原图的解码内存；不够清晰就回退原图，避免气泡发虚
              source={{ uri: bubbleImageUri }}
              style={[
                styles.messageImage,
                { width: imageWidth, height: imageHeight },
              ]}
              transition={120}
              onLoad={({ source }) => {
                if (source.width <= 0 || source.height <= 0) {
                  return;
                }
                const next = source.width / source.height;
                // 与消息自带比例相差不到 1% 就沿用，避免为亚像素差异再触发一次布局
                if (knownRatio && Math.abs(next - knownRatio) / knownRatio < 0.01) {
                  return;
                }
                setLoadedRatio(next);
              }}
              onLoadEnd={() => setImageLoading(false)}
            />
            {imageLoading ? (
              <View pointerEvents="none" style={[styles.imageLoadingPlaceholder, { width: imageWidth, height: imageHeight }]}>
                <ActivityIndicator size="small" color={colors.textMuted} />
              </View>
            ) : null}
          </Pressable>
        ) : item.kind === "roomInvite" ? (
          <Pressable
            accessibilityLabel={`进入${item.isMine ? myName : peerName}分享的语聊房`}
            accessibilityRole="button"
            onPress={() => onEnterRoomInvite(item.roomId, item.roomVersion)}
            style={styles.roomInviteCard}
          >
            <View style={styles.roomInviteIconWrap}>
              <Image
                source={require("../../../../assets/svgs/room-invite.svg")}
                style={styles.roomInviteIcon}
              />
            </View>
            <View style={styles.roomInviteBody}>
              <Text numberOfLines={1} style={styles.roomInviteTitle}>
                语聊房邀请
              </Text>
              <View style={styles.roomInviteSender}>
                <UserAvatar userId={item.isMine ? myUserId : peerUserId} frame={item.isMine ? undefined : peerAppearance?.avatarFrame} source={item.isMine ? myAvatar : peerAvatar} size={14} imageStyle={styles.roomInviteAvatar} />
                <UserNickname userId={item.isMine ? myUserId : peerUserId} numberOfLines={1} style={styles.roomInviteName}>
                  {item.isMine ? myName : peerName}
                </UserNickname>
              </View>
            </View>
            <View style={styles.roomInviteButton}>
              <Text style={styles.roomInviteButtonText}>进入</Text>
            </View>
          </Pressable>
        ) : item.kind === "channelInvite" ? (
          // 频道大厅邀请卡沿用语聊房邀请的配色
          <Pressable
            accessibilityLabel={`进入${item.isMine ? myName : peerName}分享的频道大厅`}
            accessibilityRole="button"
            onPress={() => onEnterChannelInvite(item.clubId, item.roomId)}
            style={styles.roomInviteCard}
          >
            <View style={styles.roomInviteIconWrap}>
              <Channel20Regular width={21} height={21} color="#FE1F4C" />
            </View>
            <View style={styles.roomInviteBody}>
              <Text numberOfLines={1} style={styles.roomInviteTitle}>
                频道大厅邀请
              </Text>
              <View style={styles.roomInviteSender}>
                <UserAvatar userId={item.isMine ? myUserId : peerUserId} frame={item.isMine ? undefined : peerAppearance?.avatarFrame} source={item.isMine ? myAvatar : peerAvatar} size={14} imageStyle={styles.roomInviteAvatar} />
                <UserNickname userId={item.isMine ? myUserId : peerUserId} numberOfLines={1} style={styles.roomInviteName}>
                  {item.isMine ? myName : peerName}
                </UserNickname>
              </View>
            </View>
            <View style={styles.roomInviteButton}>
              <Text style={styles.roomInviteButtonText}>进入</Text>
            </View>
          </Pressable>
        ) : item.kind === "afterSale" ? (
          <AfterSaleOrderCard item={item} onOpenManage={onOpenAfterSaleManage} />
        ) : item.kind === "roomOrderInvite" ? (
          <RoomOrderInviteCard inviteId={item.inviteId} />
        ) : item.kind === "orderNotify" ? (
          <OrderNotifyCard item={item} onOpenOrder={onOpenOrder} onOpenTransferTask={onOpenTransferTask}
            onOpenTransferManage={onOpenTransferManage} onContactTransferBuyer={onContactTransferBuyer} />
        ) : item.kind === "csInvite" ? (
          <CsInviteCard item={item} />
        ) : propGrant ? (
          <PropGrantCard grant={propGrant} />
        ) : item.kind === "channelReceptionCall" ? (
          <ChannelReceptionCard item={item} />
        ) : item.kind === "markdown" && examNotify ? (
          <ExamNotifyCard notify={examNotify} onView={onOpenExamOrders} />
        ) : item.kind === "markdown" ? (
          <MarkdownMessage content={item.text} />
        ) : (
          // 文案消息长按弹操作菜单（复制）；热区铺满整个气泡（用负外边距抵消内边距），
          // 短按不响应，避免误触挡住列表滚动
          <Pressable
            accessibilityHint="长按弹出消息菜单"
            delayLongPress={350}
            onLongPress={openCopyMenu}
            style={styles.bubbleTextPressable}
          >
            <Text style={[styles.bubbleText, bubbleTextColor ? { color: bubbleTextColor } : undefined]}>{item.text}</Text>
          </Pressable>
        )}
      </View>
      {item.isMine && (
        <Pressable
          accessibilityLabel="查看我的主页"
          accessibilityRole="button"
          disabled={!onOpenMyProfile}
          hitSlop={6}
          onPress={onOpenMyProfile}
        >
          <UserAvatar userId={myUserId} source={myAvatar} size={36} imageStyle={styles.messageAvatar} />
        </Pressable>
      )}
      {item.status === "failed" ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onRetry(item.clientId || "")}
        >
          <Text style={styles.retryLabel}>重试</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  giftPanel: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 20 },
  screen: { flex: 1, backgroundColor: "#F7F7F7" },
  // 弹窗模式底色按设计稿 Gray-03 #F5F6F7
  screenSheet: { backgroundColor: "#F5F6F7" },
  header: {
    backgroundColor: "#FFFFFF",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#EBEBEB",
  },
  headerSheet: { borderBottomColor: "#E9E9EB" },
  headerRow: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
  },
  // 弹窗头部按设计稿高 56，右上角多一个关闭按钮
  headerRowSheet: { height: 56 },
  // 页面头部按设计稿 nav/middle-title 右侧留白 16（更多按钮图标贴右边）
  headerRowPage: { paddingRight: 16 },
  headerButton: {
    width: 40,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  // 设计稿更多图标为 32×32，按钮与图标同宽，右侧留白 16
  headerMoreButton: { width: 32 },
  headerMoreIcon: { width: 32, height: 32 },
  headerIcon: { width: 24, height: 24 },
  headerCloseIcon: { width: 32, height: 32 },
  identity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerIdentityText: { flexShrink: 1, minWidth: 0, gap: 2, alignItems: "flex-start" },
  headerNameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  customBubbleBackground: { backgroundColor: "transparent" },
  // 抵消装饰层向两侧超出的距离，使气泡边缘与功能卡片对齐。
  customBubbleInset: { marginHorizontal: 10 },
  headerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#EBEBEB",
  },
  name: {
    flexShrink: 1,
    color: "#333333",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 22,
  },
  onlineStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  onlineIcon: { width: 6, height: 6 },
  onlineText: { color: "#2FC273", fontSize: 12 },
  offlineText: { color: "#999999" },
  messageArea: { flex: 1, overflow: "hidden" },
  messageList: {
    flexGrow: 1,
    // 倒序列表中布局的 flex-end 映射为视觉顶部：内容不满一屏时从顶部开始展示
    justifyContent: "flex-end",
    paddingTop: 8,
    paddingBottom: 12,
  },
  // 倒序列表中 paddingTop 落在屏幕底部（最新消息一侧）；系统会话无输入框，用大留白替代
  messageListSystem: { paddingTop: 48 },
  orderAssistantEmpty: { flex: 1 },
  orderAssistantLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  timeSeparator: {
    minHeight: 32,
    paddingVertical: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  timeSeparatorText: {
    color: "#999999",
    fontSize: 12,
    lineHeight: 18,
  },
  bubbleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  orderNotifyMessageRow: { paddingRight: 36 },
  platformNotificationRow: { paddingHorizontal: 16 },
  mineRow: { justifyContent: "flex-end", paddingLeft: 36, paddingRight: 16 },
  messageAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#EBEBEB",
  },
  bubble: {
    maxWidth: "74%",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  theirBubble: { backgroundColor: "#FFFFFF" },
  // 统一采用快速匹配取消通知长文气泡的宽度，短通知也保持一致。
  platformNotificationBubble: { flex: 0, width: "74%", maxWidth: "74%" },
  mineBubble: { backgroundColor: "#FFF2F5" },
  retryLabel: {
    color: "#FE1F4C",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 8,
  },
  errorBanner: {
    color: "#FE1F4C",
    backgroundColor: "#FFF1F3",
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    textAlign: "center",
  },
  bubbleText: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
  },
  // 负外边距抵消气泡内边距、再用同值内边距补回，文案位置不变但热区覆盖整个气泡
  bubbleTextPressable: {
    marginHorizontal: -12,
    marginVertical: -8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  copyMenuLayer: { flex: 1 },
  // 浅色气泡菜单：白色浮层 + 大圆角 + 柔和投影，避免深色菜单压在聊天背景上过重
  copyMenu: {
    position: "absolute",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
  },
  copyMenuItem: { flex: 1, alignItems: "center", justifyContent: "center" },
  copyMenuText: { color: "#1A1A1A", fontSize: 15, lineHeight: 20 },
  // 指向被选中气泡的三角箭头，与菜单同色
  copyMenuArrow: {
    position: "absolute",
    width: 0,
    height: 0,
    borderLeftWidth: COPY_MENU_ARROW / 2,
    borderRightWidth: COPY_MENU_ARROW / 2,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
  // 菜单在气泡上方时箭头朝下，在下方时箭头朝上
  copyMenuArrowDown: {
    borderTopWidth: COPY_MENU_ARROW / 2,
    borderTopColor: "#FFFFFF",
  },
  copyMenuArrowUp: {
    borderBottomWidth: COPY_MENU_ARROW / 2,
    borderBottomColor: "#FFFFFF",
  },
  imageBubble: {
    padding: 0,
    overflow: "hidden",
    backgroundColor: "transparent",
    borderWidth: 0,
  },
  imageLoadingPlaceholder: {
    position: "absolute",
    top: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.skeleton,
  },
  roomInviteBubble: {
    maxWidth: "84%",
    padding: 0,
    backgroundColor: "transparent",
  },
  roomInviteCard: {
    width: 240,
    maxWidth: "100%",
    minHeight: 72,
    padding: 12,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  roomInviteIconWrap: {
    width: 42,
    height: 42,
    flexShrink: 0,
    borderRadius: 21,
    backgroundColor: "#FFF2F5",
    alignItems: "center",
    justifyContent: "center",
  },
  roomInviteIcon: { width: 21, height: 21 },
  roomInviteBody: { flex: 1, minWidth: 0, gap: 2 },
  roomInviteTitle: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  roomInviteSender: { flexDirection: "row", alignItems: "center", gap: 4 },
  roomInviteAvatar: { width: 14, height: 14, borderRadius: 7 },
  roomInviteName: {
    flexShrink: 1,
    color: "#808080",
    fontSize: 12,
    lineHeight: 16,
  },
  roomInviteButton: {
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: "#FE1F4C",
  },
  roomInviteButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
  },
  messageImage: { backgroundColor: "transparent" },
  composer: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    paddingTop: 12,
    gap: 8,
  },
  // 弹窗模式输入区按设计稿：底部浅灰区 + 单行白色输入条
  composerSheet: {
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    backgroundColor: "#F7F7F7",
    paddingTop: 8,
    // 弹窗内输入条左右留白 12
    paddingHorizontal: 12,
    gap: 8,
  },
  // 弹窗模式输入条：单行 44 高，多行时随内容增高；图标贴底部对齐（仿微信）
  composerSheetBar: {
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    gap: 12,
  },
  giftComposer: { backgroundColor: "#F2F2F2", paddingHorizontal: 16 },
  giftComposerRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  giftComposerBar: { flex: 1, minWidth: 0, borderRadius: 24, gap: 10 },
  giftButton: {
    width: 42,
    height: 42,
    marginBottom: 1,
    borderRadius: 21,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  // 页面模式输入框外壳：44 = 单行 22 + 上下内边距 11；左右留白 12
  inputWrapPage: {
    backgroundColor: "#F7F7F7",
    borderRadius: 8,
    marginHorizontal: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  inputWrapSheet: { flex: 1, paddingVertical: 11 },
  input: {
    padding: 0,
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    textAlignVertical: "top",
  },
  // 图标与单行文本垂直居中：底部留 10（44 条内 (44-24)/2）
  toolButtonSheet: { marginBottom: 10 },
  // 弹窗模式发送按钮与图标行底部对齐
  sendButtonSheet: { marginBottom: 10 },
  emojiPanel: { backgroundColor: "#FFFFFF" },
  // 表情/相册/发送按钮行左右留白 12
  composerActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
  },
  toolButtons: { flexDirection: "row", gap: 16 },
  toolButton: { width: 24, height: 24 },
  toolButtonDisabled: { opacity: 0.45 },
  toolIcon: { width: 24, height: 24 },
  sendButton: {
    minWidth: 48,
    height: 24,
    borderRadius: 999,
    paddingHorizontal: 12,
    backgroundColor: "#FE1F4C",
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  sendButtonDisabled: { opacity: 0.55 },
  sendText: {
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 18,
  },
  sendIcon: { width: 14, height: 14 },
  afterSaleGuide: {
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 12,
    backgroundColor: "#FFF2F5",
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  afterSaleGuideCopy: { flex: 1, minWidth: 0 },
  afterSaleGuideTitle: { color: "#111", fontSize: 14, fontWeight: "600" },
  afterSaleGuideSub: { color: "#888", fontSize: 11, marginTop: 4 },
  afterSaleGuideButton: { color: "#FE1F4C", fontSize: 13, fontWeight: "600" },
  afterSaleGuideButtonDisabled: { opacity: 0.55 },
  afterSaleGuideClose: {
    width: 24,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  afterSaleGuideCloseText: { color: "#999", fontSize: 22, lineHeight: 24 },
  orderNotifyBubble: {
    flex: 1,
    minWidth: 0,
    maxWidth: "100%",
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  // 考核通知卡片：与订单卡片一样占满行宽，内边距由卡片组件自带（设计稿 padding 12）
  examNotifyBubble: {
    flex: 1,
    minWidth: 0,
    maxWidth: "100%",
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.7)",
  },
  settingsSheet: {
    backgroundColor: "#F7F7F7",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  modalKeyboard: { flex: 1 },
  sheetTitleRow: {
    height: 56,
    paddingHorizontal: 16,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sheetTitle: {
    color: "#0A0A0A",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
  },
  sheetClose: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCloseText: {
    color: "#CCCCCC",
    fontSize: 30,
    fontWeight: "300",
    lineHeight: 30,
  },
  sheetOptions: { paddingHorizontal: 12, paddingTop: 12, gap: 8 },
  sheetOption: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sheetOptionText: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  sheetOptionRight: {
    minWidth: 24,
    maxWidth: "70%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sheetNote: {
    color: "#999999",
    fontSize: 13,
    maxWidth: 160,
  },
  sheetArrow: { width: 16, height: 16 },
  switch: {
    width: 38,
    height: 20,
    borderRadius: 10,
    padding: 2,
    justifyContent: "center",
    backgroundColor: "#CCCCCC",
  },
  switchActive: { backgroundColor: "#FE1F4C" },
  switchKnob: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
  },
  switchKnobActive: { alignSelf: "flex-end" },
  noteBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
  },
  noteDialog: {
    width: "100%",
    maxWidth: 360,
    padding: 20,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
  },
  noteTitle: {
    color: "#0A0A0A",
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 24,
  },
  noteInput: {
    height: 44,
    marginTop: 16,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "#F7F7F7",
    color: "#0A0A0A",
    fontSize: 14,
  },
  noteActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 16,
  },
  noteCancel: {
    minWidth: 64,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  noteCancelText: { color: "#666666", fontSize: 14 },
  noteConfirm: {
    minWidth: 64,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    backgroundColor: "#FE1F4C",
  },
  noteConfirmText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
