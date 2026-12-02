import { Checkmark16Regular, ChevronDown16Regular, ChevronRight16Regular, GiftRegular } from "@fluentui/react-native-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { ActivityIndicator, AppState, BackHandler, FlatList, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { AndroidSoftInputModes, KeyboardController } from "react-native-keyboard-controller";

import type { ManagedGiftMessage } from "@/features/message/message-state";
import { colors } from "@/shared/theme/tokens";
import { getDDinProStyle } from "@/shared/theme/typography";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { CachedImage } from "@/shared/ui/CachedImage";
import { showToast } from "@/shared/ui/app-toast";
import { fetchGiftShop, fetchGiftWallet, GIFT_WALLET_QUERY, GiftSendRejectedError, MAX_GIFT_QUANTITY, roomGiftMessageId, sendGift, sendPrivateGift, type RoomGiftOrder, type RoomGiftRecipient, type ShopGift } from "../gift.api";
import { preloadSvgaGift } from "../svga-gift-cache";
import { useChannelGiftBurst } from "../use-channel-gift-burst";
import { GiftTagImage } from "./GiftTagImage";
import { GiftPanelBackdrop } from "./GiftPanelBackdrop";

const diamondIcon = require("../../../../assets/gift/gift-diamond.png");
const ROOM_GIFT_LONG_PRESS_MS = 450;
const ROOM_GIFT_REPEAT_MS = 500;
const GIFT_TILE_REPEAT_MS = 1000;
const GIFT_UNAVAILABLE_PROMPT = { title: "送礼失败", message: "当前礼物不支持购买" };

export type PrivateGiftSheetHandle = { dismiss: () => void };
type PendingGiftRequest = { requestNo: string; holdId?: string };

type RoomGiftPanelOptions = {
  roomId: string;
  roomVersion?: string;
  source: "ROOM_BAR" | "ROOM_MEMBER_CARD";
  recipients: RoomGiftRecipient[];
  recipientBar: ReactNode;
  senderAvatar?: string;
  bottomInset: number;
  channel?: boolean;
  giftOriginRef?: Ref<View>;
  onPrepare?: (gift?: ShopGift) => void;
  onSendStart?: (order: RoomGiftOrder) => (() => void) | undefined;
  onSent: (order: RoomGiftOrder) => void;
  onPendingOrders?: (orders: RoomGiftOrder[]) => void;
  onRecipientsLeft?: (userIds: string[]) => void;
};

type PrivateGiftSheetProps = {
  ref?: Ref<PrivateGiftSheetHandle>;
  active: boolean;
  token: string;
  senderId: string;
  senderName: string;
  onClose: () => void;
  onRecharge: () => void;
  onPrepare?: (gift?: ShopGift) => void;
  bottomInset?: number;
  blurTarget?: RefObject<View | null>;
} & (
  | { room?: undefined; receiverId: string; receiverName: string; source?: "IM_SESSION" | "PERSONAL_HOME"; onSent: (message?: ManagedGiftMessage) => void; onHoldOrderStart?: () => (confirmedMessageId?: string) => void }
  | { room: RoomGiftPanelOptions; source?: undefined; receiverId?: undefined; receiverName?: undefined; onSent?: undefined; onHoldOrderStart?: undefined }
);

function formatDiamonds(value: number) {
  return value.toLocaleString("zh-CN", { maximumFractionDigits: 8, useGrouping: false });
}

export function PrivateGiftSheet({ visible = true, ...props }: PrivateGiftSheetProps & { visible?: boolean }) {
  const requests = useRef(new Map<string, PendingGiftRequest>());
  const [pendingRequests, setPendingRequests] = useState<ReadonlySet<string>>(new Set());

  if (!visible) {
    return null;
  }
  return (
    <PrivateGiftPanel
      {...props}
      requests={requests}
      pendingRequests={pendingRequests}
      setPendingRequests={setPendingRequests}
    />
  );
}

function PrivateGiftPanel({
  ref,
  active,
  token,
  senderId,
  senderName,
  receiverId,
  receiverName,
  source,
  room,
  onClose,
  onRecharge,
  onSent,
  onHoldOrderStart,
  onPrepare,
  bottomInset = 0,
  blurTarget,
  requests,
  pendingRequests,
  setPendingRequests,
}: PrivateGiftSheetProps & {
  requests: RefObject<Map<string, PendingGiftRequest>>;
  pendingRequests: ReadonlySet<string>;
  setPendingRequests: (keys: ReadonlySet<string>) => void;
}) {
  const { height } = useWindowDimensions();
  const queryClient = useQueryClient();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [giftId, setGiftId] = useState<string | null>(null);
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [quantityOpen, setQuantityOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [repeatMode, setRepeatMode] = useState<"tile" | "button" | null>(null);
  const [customQuantity, setCustomQuantity] = useState<string | null>(null);
  const editingQuantity = customQuantity !== null;
  const [quantityKeyboardInset, setQuantityKeyboardInset] = useState(0);
  const panelRef = useRef<View>(null);
  const keyboardTopRef = useRef<number | null>(null);
  const [prompt, setPrompt] = useState<{ title?: string; message: string; recharge?: boolean } | null>(null);
  const sendingRef = useRef(false);
  const roomGiftPress = useRef<"tap" | "holding" | "held">("tap");
  const tileHold = useRef<{ id: string; giftId: string; recipientKey: string; remainingBalance: number } | null>(null);

  // 房间/账号切换或面板卸载后，迟到的离房回执不能打开新会话的弹窗。
  const roomScope = JSON.stringify([token, senderId, room?.roomId, room?.roomVersion]);
  const currentRoomScope = useRef({ active });
  useLayoutEffect(() => {
    currentRoomScope.current = { active };
    return () => { currentRoomScope.current = { active: false }; };
  }, [roomScope, active]);

  const shopType = room ? "ROOM" : "IM";
  const shop = useQuery({
    queryKey: ["gift", "shop", shopType, token],
    queryFn: ({ signal }) => fetchGiftShop(token, shopType, signal),
    enabled: active,
    staleTime: 60_000,
    retry: false,
  });
  const wallet = useQuery({
    queryKey: [...GIFT_WALLET_QUERY, token],
    queryFn: ({ signal }) => fetchGiftWallet(token, signal),
    select: (value) => value.diamondBalance,
    enabled: active,
    retry: false,
  });
  const catalog = shop.data;
  const balance = wallet.data;
  const tabs = catalog?.categories ?? [];
  const category = tabs.find((item) => item.categoryId === categoryId) ?? tabs[0];
  const gifts = category?.gifts ?? [];
  const defaultGift = gifts.find((item) => !item.memberExclusiveLabel);
  const gift = giftId === null ? defaultGift : gifts.find((item) => item.giftId === giftId && !item.memberExclusiveLabel);
  const animationUrl = gift?.mobileAnimationUrl;
  const prepareRoomGift = room?.onPrepare ?? onPrepare;
  useEffect(() => {
    if (!active || !prepareRoomGift) {
      prepareRoomGift?.(undefined);
      return;
    }
    // 快速扫过礼物列表时不连续创建大型位图，只解码停留选中的一份素材。
    const timer = setTimeout(() => prepareRoomGift(gift), 150);
    return () => {
      clearTimeout(timer);
      prepareRoomGift(undefined);
    };
  }, [active, gift, prepareRoomGift]);
  useEffect(() => {
    if (active) {
      return preloadSvgaGift(animationUrl);
    }
  }, [active, animationUrl]);
  const quantities = catalog?.quantities ?? [];
  const recipientCount = room?.recipients.length ?? 1;
  const total = gift ? gift.price * selectedQuantity * recipientCount : 0;
  const gridHeight = Math.min(216, height * 0.30);
  const recipientKey = room ? [room.roomId, room.roomVersion, room.source, ...room.recipients.map(({ userId }) => userId).sort()].join(":") : `${source ?? "IM_SESSION"}:${receiverId}`;
  function getRequestKey(giftId: string, quantity: number) {
    return `${giftId}:${quantity}:${recipientKey}`;
  }
  const requestKey = gift ? getRequestKey(gift.giftId, selectedQuantity) : "";
  const needsRecharge = balance !== undefined && balance < total && !pendingRequests.has(requestKey);
  const canRepeatRoom = Boolean(room && active && !prompt && gift && recipientCount
    && balance !== undefined && balance >= total && Number.isSafeInteger(total));
  const repeating = repeatMode !== null;
  const tileRepeating = repeatMode === "tile";
  const customValue = Number(customQuantity);
  const customValid = customQuantity !== null && /^[0-9]+$/.test(customQuantity)
    && Number.isInteger(customValue) && customValue >= 1 && customValue <= MAX_GIFT_QUANTITY;
  const channelBurst = useChannelGiftBurst({
    active: Boolean(room?.channel && active),
    context: { token, roomId: room?.roomId ?? "", roomVersion: room?.roomVersion ?? "",
      sender: { userId: senderId, nickname: senderName, avatar: room?.senderAvatar } },
    balance,
    onStart: room?.onSendStart,
    onSent: room?.onSent,
    onSingleSent: onClose,
    onPendingOrders: room?.onPendingOrders,
    onRecipientsLeft: (ids) => {
      stopRepeating();
      if (room?.onRecipientsLeft) {
        room.onRecipientsLeft(ids);
      } else {
        setPrompt({ message: "收礼人已离开房间，请重新选择赠送对象" });
      }
    },
    notify: (message, recharge, giftUnavailable) => {
      stopRepeating();
      setPrompt(giftUnavailable ? GIFT_UNAVAILABLE_PROMPT : { message, recharge });
    },
    unavailable: (id) => {
      setGiftId(id);
      shop.refetch();
    },
    refresh: async () => {
      queryClient.invalidateQueries({ queryKey: ["gift", "room-records", room?.roomId, token] });
      queryClient.invalidateQueries({ queryKey: ["gift", "wallet-details", token] });
      queryClient.invalidateQueries({ queryKey: ["pay", "starBalance", token] });
      const result = await wallet.refetch();
      return result.data;
    },
  });

  useLayoutEffect(() => {
    if (!active || Platform.OS !== "android") {
      return;
    }
    // 自定义数量只移动输入条，不让系统 resize 连带抬高整块礼物面板。
    KeyboardController.setInputMode(AndroidSoftInputModes.SOFT_INPUT_ADJUST_NOTHING);
    return () => KeyboardController.setDefaultMode();
  }, [active]);

  const alignQuantityInput = useCallback(() => {
    const keyboardTop = keyboardTopRef.current;
    if (keyboardTop === null) {
      return;
    }
    // 输入条绝对定位在键盘上沿，面板及底部按钮保持原位。
    panelRef.current?.measureInWindow((_x, y, _width, panelHeight) => {
      if (panelHeight > 0 && keyboardTopRef.current === keyboardTop) {
        setQuantityKeyboardInset(Math.max(0, Math.ceil(y + panelHeight - keyboardTop)));
      }
    });
  }, []);

  useEffect(() => {
    if (!editingQuantity) {
      return;
    }
    const show = (keyboardTop: number) => {
      keyboardTopRef.current = keyboardTop;
      alignQuantityInput();
    };
    const hide = () => {
      keyboardTopRef.current = null;
      setQuantityKeyboardInset(0);
      // 收起键盘即取消本次编辑，避免输入条落到底部后遮挡赠送按钮。
      setCustomQuantity(null);
      setQuantityOpen(false);
    };
    const showSubscription = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardDidChangeFrame" : "keyboardDidShow",
      (event) => show(event.endCoordinates.screenY),
    );
    const hideSubscription = Keyboard.addListener("keyboardDidHide", hide);
    const keyboard = Keyboard.metrics();
    if (keyboard) {
      show(keyboard.screenY);
    }
    return () => {
      keyboardTopRef.current = null;
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [alignQuantityInput, editingQuantity]);

  const closeQuantities = useCallback(() => {
    if (customQuantity !== null) {
      Keyboard.dismiss();
    }
    setQuantityOpen(false);
    setCustomQuantity(null);
    setQuantityKeyboardInset(0);
  }, [customQuantity]);

  const dismiss = useCallback(() => {
    if (!active || prompt || sendingRef.current) {
      return;
    }
    if (quantityOpen) {
      closeQuantities();
    } else {
      onClose();
    }
  }, [active, closeQuantities, onClose, prompt, quantityOpen]);
  useImperativeHandle(ref, () => ({ dismiss }), [dismiss]);

  useEffect(() => {
    if (!active || prompt) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [active, dismiss, prompt]);

  function confirmCustomQuantity() {
    if (customValid) {
      setSelectedQuantity(customValue);
      closeQuantities();
    }
  }

  function recharge() {
    if (!active || sendingRef.current) {
      return;
    }
    setPrompt(null);
    closeQuantities();
    onRecharge();
  }

  function refreshBalance() {
    void queryClient.invalidateQueries({ queryKey: [...GIFT_WALLET_QUERY, token] });
    void queryClient.invalidateQueries({ queryKey: ["gift", "wallet-details", token] });
    void queryClient.invalidateQueries({ queryKey: ["pay", "starBalance", token] });
  }

  const stopRepeating = useCallback(() => {
    if (roomGiftPress.current !== "holding" && !tileHold.current) {
      return;
    }
    if (roomGiftPress.current === "holding") {
      roomGiftPress.current = "held";
    }
    tileHold.current = null;
    setRepeatMode(null);
  }, []);

  // 离开页面、切换账号或收礼对象时结束当前手势，返回后须重新长按。
  useEffect(() => () => stopRepeating(), [active, recipientKey, senderId, stopRepeating, token]);

  async function send(fromHold: boolean, sendingGift = gift, quantity = selectedQuantity) {
    if (!active || prompt || !sendingGift || !recipientCount || sendingRef.current) {
      return;
    }
    const cost = sendingGift.price * quantity * recipientCount;
    if (!Number.isSafeInteger(cost)) {
      return;
    }
    closeQuantities();
    if (room?.channel) {
      channelBurst.enqueue({ token, roomId: room.roomId, roomVersion: room.roomVersion ?? "", source: room.source,
        sender: { userId: senderId, nickname: senderName, avatar: room.senderAvatar },
        gift: sendingGift, recipients: room.recipients, quantity }, fromHold ? "immediate" : "batch");
      return;
    }
    const sendingScope = currentRoomScope.current;
    const canShowRoomResult = () => !room || (currentRoomScope.current === sendingScope && sendingScope.active);
    const sendingKey = getRequestKey(sendingGift.giftId, quantity);
    const existingRequest = requests.current.get(sendingKey);
    const hold = fromHold ? tileHold.current : null;
    // 响应丢失后用同一请求号核对订单，即使第一次扣款后余额已不足。
    if (!existingRequest) {
      if (balance === undefined) {
        if (fromHold) {
          stopRepeating();
        }
        setPrompt({ message: "钻石余额暂不可用，请刷新后重试" });
        return;
      }
      if (Math.min(balance, hold?.remainingBalance ?? Infinity) < cost) {
        if (fromHold) {
          stopRepeating();
          if (hold) {
            setPrompt({ message: "钻石余额不足", recharge: true });
          }
        } else {
          recharge();
        }
        return;
      }
    }
    const request = existingRequest ?? { requestNo: randomUUID(), holdId: hold?.id };
    const { requestNo, holdId } = request;
    const releaseEchoes = holdId ? onHoldOrderStart?.() : undefined;
    requests.current.set(sendingKey, request);
    sendingRef.current = true;
    setSending(true);
    let message: ManagedGiftMessage | undefined;
    let roomOrder: RoomGiftOrder | undefined;
    let cancelFlight: (() => void) | undefined;
    try {
      preloadSvgaGift(sendingGift.mobileAnimationUrl);
      const action = { giftId: sendingGift.giftId, quantity, requestNo };
      if (room) {
        const recipients = room.recipients;
        const requestedAt = new Date();
        // 本机先同步预览轨迹与特效，接口和 IM 确认后才更新公屏；失败时撤掉预览。
        cancelFlight = room.onSendStart?.({
          id: roomGiftMessageId(requestNo), sender: { userId: senderId, nickname: senderName, avatar: room.senderAvatar },
          recipients, gift: sendingGift, quantity, sentAt: requestedAt.getTime(),
        });
        const sent = await sendGift(token, {
          ...action, shopType: "ROOM", roomId: room.roomId, source: room.source,
          receiverIds: recipients.map(({ userId }) => userId),
        });
        const completedAt = new Date();
        roomOrder = {
          id: roomGiftMessageId(requestNo), sender: { userId: senderId, nickname: senderName, avatar: room.senderAvatar },
          recipients: recipients.filter(({ userId }) => sent.has(userId)), gift: sendingGift, quantity, sentAt: completedAt.getTime(),
        };
        if (canShowRoomResult() && sent.leftRecipientIds?.length && room.onRecipientsLeft) {
          stopRepeating();
          room.onRecipientsLeft?.(sent.leftRecipientIds);
        } else if (canShowRoomResult() && sent.size < recipients.length) {
          stopRepeating();
          setPrompt({ message: `已成功赠送给${sent.size}人，${recipients.length - sent.size}人赠送失败` });
        }
        void queryClient.invalidateQueries({ queryKey: ["gift", "room-records", room.roomId, token] });
      } else {
        const orderId = await sendPrivateGift(token, source === "PERSONAL_HOME" ? { ...action, receiverId, source } : { ...action, receiverId });
        if (orderId) {
          const now = new Date();
          message = {
            id: `gift-order-${orderId}`, kind: "gift", status: "sent", isMine: true, senderName, receiverName, giftName: sendingGift.name,
            iconUrl: sendingGift.iconUrl || sendingGift.staticResourceUrl, mobileAnimationUrl: sendingGift.mobileAnimationUrl,
            animationSize: sendingGift.animationSize, quantity, holdId, sentAt: now.getTime(),
            time: now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
          };
        }
        void queryClient.invalidateQueries({ queryKey: ["gift", "wall", receiverId] });
      }
    } catch (error) {
      cancelFlight?.();
      releaseEchoes?.();
      sendingRef.current = false;
      setSending(false);
      if (fromHold) {
        stopRepeating();
      }
      if (error instanceof GiftSendRejectedError) {
        requests.current.delete(sendingKey);
        if (canShowRoomResult() && room?.onRecipientsLeft && error.leftRecipientIds.length) {
          stopRepeating();
          room.onRecipientsLeft?.(error.leftRecipientIds);
        } else if (canShowRoomResult() && (!fromHold || hold || !error.insufficientBalance)) {
          setPrompt(error.giftUnavailable ? GIFT_UNAVAILABLE_PROMPT : { message: error.message, recharge: error.insufficientBalance });
        }
        if (error.giftUnavailable) {
          setGiftId(sendingGift.giftId);
          shop.refetch();
        }
        if (error.insufficientBalance) {
          refreshBalance();
        }
      } else if (canShowRoomResult()) {
        setPrompt({ message: "暂未确认送礼结果，再次赠送相同礼物和数量会自动核对这笔请求" });
      }
      setPendingRequests(new Set(requests.current.keys()));
      return;
    }
    releaseEchoes?.(message?.id);
    requests.current.delete(sendingKey);
    setPendingRequests(new Set(requests.current.keys()));
    refreshBalance();
    if (hold && tileHold.current === hold) {
      // 钱包刷新可能还在路上，连送期间也要扣减本次手势的可用余额。
      tileHold.current = { ...hold, remainingBalance: hold.remainingBalance - cost };
    }
    if (fromHold || room) {
      sendingRef.current = false;
      setSending(false);
    }
    if (room && roomOrder) {
      room.onSent(roomOrder);
      if (!fromHold && canShowRoomResult() && roomOrder.recipients.length === room.recipients.length) {
        onClose();
      }
      return;
    }
    onSent?.(message);
    if (!fromHold) {
      onClose();
    }
    // 已有礼物卡片时由聊天页播动效，避免居中的提示遮住画面。
    if (!message) {
      showToast("赠送成功");
    }
  }

  function beginGiftPress() {
    roomGiftPress.current = "tap";
  }

  function sendOnce() {
    if (roomGiftPress.current === "tap" && !tileHold.current) {
      if (!recipientCount) {
        showToast("请先选择收礼人");
        return;
      }
      if (needsRecharge) {
        return recharge();
      }
      return send(false);
    }
  }

  function startRepeating() {
    // 一次长按已经消费了点击，避免松手产生额外订单。
    roomGiftPress.current = "held";
    if (!canRepeatRoom || AppState.currentState !== "active" || sendingRef.current) {
      return;
    }
    roomGiftPress.current = "holding";
    setRepeatMode("button");
    return send(true);
  }

  function startTileRepeating(item: ShopGift) {
    if (!active || prompt || item.memberExclusiveLabel || sendingRef.current || tileHold.current || AppState.currentState !== "active") {
      return;
    }
    if (!recipientCount) {
      showToast("请先选择收礼人");
      return;
    }
    setGiftId(item.giftId);
    tileHold.current = { id: randomUUID(), giftId: item.giftId, recipientKey, remainingBalance: balance ?? 0 };
    setRepeatMode("tile");
    return send(true, item, 1);
  }

  const repeatSend = useEffectEvent(() => {
    const hold = tileHold.current;
    if (hold) {
      if (!active || prompt || gift?.giftId !== hold.giftId || recipientKey !== hold.recipientKey || AppState.currentState !== "active") {
        stopRepeating();
        return;
      }
      send(true, gift, 1);
      return;
    }
    if (roomGiftPress.current !== "holding") {
      return;
    }
    if (!canRepeatRoom) {
      stopRepeating();
      return;
    }
    send(true);
  });

  const repeatMs = tileRepeating ? GIFT_TILE_REPEAT_MS : ROOM_GIFT_REPEAT_MS;
  useEffect(() => {
    if (!repeating) {
      return;
    }
    const timer = setInterval(() => repeatSend(), repeatMs);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        stopRepeating();
      }
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [repeatMs, repeating, stopRepeating]);

  const sendDisabled = tileRepeating || (sending && !repeating) || !gift || !Number.isSafeInteger(total);
  const sendLabel = needsRecharge && !tileRepeating ? "充值后赠送" : repeating ? "连送中" : sending ? "赠送中" : "赠送";
  const emptyText = catalog && !catalog.enabled ? "礼物商店暂未开放" : "暂无可赠送的礼物";

  const panelBottomPadding = Math.max(24, room?.bottomInset ?? bottomInset);

  return (
    <View
      ref={panelRef}
      collapsable={false}
      onLayout={editingQuantity ? alignQuantityInput : undefined}
      style={[styles.sheet, room && styles.roomSheet, { paddingBottom: panelBottomPadding }]}
    >
      {room ? <GiftPanelBackdrop target={blurTarget} /> : null}
      {room?.recipientBar}
      <View style={styles.header}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsScroll} contentContainerStyle={styles.tabs}>
          {tabs.map((item) => (
            <Pressable
              key={item.categoryId}
              accessibilityRole="tab"
              accessibilityState={{ selected: item === category }}
              disabled={sending || tileRepeating}
              onPress={() => {
                setCategoryId(item.categoryId);
                setGiftId(null);
                closeQuantities();
              }}
              style={styles.tab}
            >
              <Text style={[styles.tabText, room && styles.roomMuted, item === category && (room ? styles.roomActiveTab : styles.activeTab)]}>{item.name}</Text>
              {item === category ? <View style={styles.tabUnderline} /> : null}
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.wallet}>
          {wallet.isError ? (
            <Pressable accessibilityRole="button" disabled={sending} onPress={() => wallet.refetch()}>
              <Text style={styles.retry}>刷新余额</Text>
            </Pressable>
          ) : (
            <Text style={[styles.balance, room && styles.roomText]}>{balance === undefined ? "--" : formatDiamonds(balance)}</Text>
          )}
          <CachedImage source={diamondIcon} style={styles.balanceDiamond} />
          <Pressable
            accessibilityLabel="充值"
            accessibilityRole="button"
            disabled={sending || tileRepeating}
            onPress={recharge}
            style={styles.recharge}
          >
            <Text style={styles.rechargeText}>充值</Text>
            <ChevronRight16Regular color={colors.brand} width={12} height={12} />
          </Pressable>
        </View>
      </View>

      <View style={{ height: gridHeight, flexShrink: 1 }}>
        {shop.isPending ? (
          <View style={styles.empty}><ActivityIndicator color={colors.brand} /></View>
        ) : shop.isError && !catalog ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>礼物加载失败</Text>
            <Pressable accessibilityRole="button" onPress={() => shop.refetch()}>
              <Text style={styles.retry}>重新加载</Text>
            </Pressable>
          </View>
        ) : !gifts.length ? (
          <View style={styles.empty}><Text style={[styles.emptyText, room && styles.roomMuted]}>{emptyText}</Text></View>
        ) : (
          <FlatList
            key={category?.categoryId}
            data={gifts}
            numColumns={4}
            keyExtractor={(item) => item.giftId}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.grid}
            renderItem={({ item }) => {
              const selected = item.giftId === gift?.giftId;
              const tileDisabled = Boolean(item.memberExclusiveLabel) || ((sending || tileRepeating) && !(tileRepeating && selected));
              const imageUrl = item.iconUrl || item.staticResourceUrl;
              const imageSource = imageUrl ? { uri: imageUrl } : undefined;
              return (
                <View style={styles.cell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}，${item.price}钻石${item.memberExclusiveLabel ? `，${item.memberExclusiveLabel}` : ""}`}
                    accessibilityHint={!item.memberExclusiveLabel
                      ? room ? "长按每秒向选中成员各赠送一个" : "长按每秒赠送一个"
                      : undefined}
                    accessibilityState={{ selected, disabled: tileDisabled }}
                    disabled={tileDisabled}
                    onPress={() => {
                      setGiftId(item.giftId);
                      closeQuantities();
                    }}
                    onLongPress={() => startTileRepeating(item)}
                    onPressOut={() => {
                      if (tileHold.current?.giftId === item.giftId) {
                        stopRepeating();
                      }
                    }}
                    delayLongPress={GIFT_TILE_REPEAT_MS}
                    style={[styles.gift, selected && styles.selectedGift, item.memberExclusiveLabel && styles.lockedGift]}
                  >
                    <View
                      ref={selected ? room?.giftOriginRef : undefined}
                      collapsable={selected && room?.giftOriginRef ? false : undefined}
                      style={styles.giftImage}
                    >
                      {imageSource ? (
                        <CachedImage contentFit="contain" source={imageSource} style={styles.giftImage} />
                      ) : (
                        <View style={styles.missingImage}><GiftRegular color={colors.brand} width={30} height={30} /></View>
                      )}
                    </View>
                    {item.tagImageUrl ? (
                      <GiftTagImage uri={item.tagImageUrl} />
                    ) : null}
                    {item.memberExclusiveLabel ? <Text style={styles.exclusiveTag}>{item.memberExclusiveLabel}</Text> : null}
                    <View style={styles.giftCaption}>
                      <Text numberOfLines={1} style={[styles.giftName, room && styles.roomText]}>{item.name}</Text>
                      <View style={styles.price}>
                        <Text numberOfLines={1} style={[styles.priceText, room && styles.roomMuted]}>{formatDiamonds(item.price)}</Text>
                        <CachedImage source={diamondIcon} style={styles.priceDiamond} />
                      </View>
                    </View>
                  </Pressable>
                </View>
              );
            }}
          />
        )}
      </View>

      {quantityOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="收起数量选项"
          onPress={closeQuantities}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View pointerEvents={editingQuantity ? "none" : "box-none"} style={styles.footer}>
        {room ? (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { bottom: -panelBottomPadding }]}
          >
            <GiftPanelBackdrop target={blurTarget} variant="footer" />
          </View>
        ) : null}
        <View pointerEvents="none" style={styles.total}>
          <Text style={[styles.totalLabel, room && styles.roomMuted]}>合计</Text>
          <Text numberOfLines={1} style={styles.totalValue}>{formatDiamonds(total)}</Text>
          <CachedImage source={diamondIcon} style={styles.totalDiamond} />
        </View>
        <View style={styles.controls}>
          <Pressable
            accessibilityLabel={`赠送数量，当前${selectedQuantity}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: quantityOpen }}
            disabled={!gift || sending || tileRepeating}
            onPress={quantityOpen ? closeQuantities : () => setQuantityOpen(true)}
            style={styles.quantity}
          >
            <Text style={[styles.quantityValue, room && styles.roomText]}>{selectedQuantity}</Text>
            <View style={quantityOpen ? styles.quantityArrowOpen : undefined}>
              <ChevronDown16Regular color={room ? "#FFFFFF99" : colors.textMuted} width={16} height={16} />
            </View>
          </Pressable>
          <Pressable
            accessibilityLabel={sendLabel === "赠送" ? "赠送礼物" : sendLabel}
            accessibilityRole="button"
            accessibilityState={{ busy: sending || repeating || channelBurst.pending }}
            disabled={sendDisabled}
            onPress={sendOnce}
            onPressIn={room ? beginGiftPress : undefined}
            onLongPress={room ? startRepeating : undefined}
            onPressOut={room ? stopRepeating : undefined}
            delayLongPress={room ? ROOM_GIFT_LONG_PRESS_MS : undefined}
            style={[styles.send, (sendDisabled || !recipientCount) && styles.sendDisabled]}
          >
            <Text style={styles.sendText}>{sendLabel}</Text>
          </Pressable>
        </View>
      </View>
      {quantityOpen && !editingQuantity ? (
        <View style={[
          styles.quantityMenu,
          { bottom: panelBottomPadding + 44 },
          room && styles.roomQuantityMenu,
        ]}>
          {room ? <GiftPanelBackdrop target={blurTarget} variant="menu" /> : null}
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
            {quantities.map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: value === selectedQuantity }}
                onPress={() => {
                  setSelectedQuantity(value);
                  closeQuantities();
                }}
                style={styles.quantityOption}
              >
                <Text style={[styles.quantityText, room && styles.roomText]}>{value}</Text>
                {value === selectedQuantity ? <Checkmark16Regular color={colors.brand} width={18} height={18} /> : null}
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" onPress={() => setCustomQuantity(String(selectedQuantity))} style={styles.quantityOption}>
              <Text style={[styles.quantityText, room && styles.roomText]}>自定义</Text>
            </Pressable>
          </ScrollView>
        </View>
      ) : null}
      {editingQuantity ? (
        <View style={[styles.customMenu, { bottom: quantityKeyboardInset }]}>
          <View style={styles.customRow}>
            <TextInput
              autoFocus
              selectTextOnFocus
              accessibilityLabel="自定义赠送数量"
              keyboardType="number-pad"
              placeholder="1–9999"
              placeholderTextColor="#CCCCCC"
              selectionColor={colors.brand}
              cursorColor={colors.brand}
              value={customQuantity}
              onChangeText={setCustomQuantity}
              onSubmitEditing={confirmCustomQuantity}
              style={styles.customInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="确认数量"
              disabled={!customValid}
              onPress={confirmCustomQuantity}
              style={[styles.confirmQuantity, !customValid && styles.sendDisabled]}
            >
              <Text style={styles.confirmQuantityText}>确认</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <AppPrompt
        visible={Boolean(prompt)}
        title={prompt?.title ?? (prompt?.recharge ? "余额不足" : "提示")}
        message={prompt?.message ?? ""}
        confirmText={prompt?.recharge ? "去充值" : "知道了"}
        cancelText={prompt?.recharge ? "取消" : undefined}
        onCancel={() => setPrompt(null)}
        onConfirm={prompt?.recharge ? recharge : () => setPrompt(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: colors.surface, flexShrink: 1 },
  roomSheet: { backgroundColor: "transparent" },
  roomText: { color: "#FFFFFF" },
  roomMuted: { color: "#FFFFFF99" },
  roomActiveTab: { color: "#FFFFFF", fontWeight: "500" },
  roomQuantityMenu: { backgroundColor: "transparent" },
  header: { paddingTop: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  tabsScroll: { flex: 1 },
  tabs: { flexDirection: "row", gap: 20 },
  tab: { minHeight: 36, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: 14, lineHeight: 22, color: colors.textSecondary },
  activeTab: { color: colors.text, fontWeight: "500" },
  tabUnderline: { position: "absolute", bottom: 3, height: 3, width: 12, borderRadius: 2, backgroundColor: colors.brand },
  wallet: { flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 4 },
  balance: { color: colors.text, fontSize: 16, lineHeight: 24, fontVariant: ["tabular-nums"] },
  balanceDiamond: { width: 12, height: 12 },
  recharge: { paddingVertical: 8, paddingLeft: 4, flexDirection: "row", alignItems: "center", gap: 2 },
  rechargeText: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: colors.brand },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  emptyText: { fontSize: 14, color: colors.textSecondary },
  retry: { fontSize: 14, color: colors.brand },
  grid: { paddingHorizontal: 15.5, paddingTop: 8, paddingBottom: 16 },
  cell: { width: "25%", paddingHorizontal: 0.5 },
  gift: { height: 96, borderRadius: 9, borderWidth: 1.4, borderColor: "transparent", alignItems: "center", justifyContent: "center", paddingHorizontal: 4, gap: 4 },
  selectedGift: { borderColor: "#FF1F69" },
  lockedGift: { opacity: 0.5 },
  exclusiveTag: { position: "absolute", right: 2, top: 3, color: "#F7DFAB", fontSize: 9, lineHeight: 13 },
  giftImage: { width: 46, height: 46 },
  giftCaption: { alignItems: "center", width: "100%" },
  missingImage: { height: 46, alignItems: "center", justifyContent: "center" },
  giftName: { maxWidth: "100%", fontSize: 12, lineHeight: 18, fontWeight: "400", color: colors.text },
  price: { flexDirection: "row", alignItems: "center", gap: 2 },
  priceText: { flexShrink: 1, fontSize: 10, lineHeight: 14, fontWeight: "500", color: colors.textSecondary },
  priceDiamond: { width: 8, height: 8 },
  footer: { minHeight: 44, paddingTop: 8, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  total: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  totalLabel: { color: colors.textSecondary, fontSize: 14, lineHeight: 22 },
  totalValue: { flexShrink: 1, color: colors.brand, fontSize: 20, lineHeight: 24, ...getDDinProStyle(600), fontVariant: ["tabular-nums"] },
  totalDiamond: { width: 14, height: 14 },
  controls: { height: 36, flexDirection: "row", borderRadius: 18, borderWidth: 1, borderColor: colors.brand, overflow: "hidden" },
  quantity: { width: 81, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingLeft: 15, paddingRight: 12 },
  quantityValue: { flex: 1, textAlign: "center", fontSize: 16, lineHeight: 24, fontWeight: "500", color: colors.text },
  quantityArrowOpen: { transform: [{ rotate: "180deg" }] },
  quantityText: { fontSize: 14, lineHeight: 22, fontWeight: "400", color: colors.text },
  send: { minWidth: 76, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, backgroundColor: colors.brand },
  sendDisabled: { opacity: 0.5 },
  sendText: { color: colors.surface, fontSize: 14, lineHeight: 22, fontWeight: "500" },
  quantityMenu: { position: "absolute", right: 16, width: 148, maxHeight: 244, paddingVertical: 8, borderRadius: 16, backgroundColor: colors.surface, boxShadow: "0px 4px 30px rgba(0,0,0,0.15)", overflow: "hidden" },
  quantityOption: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 8 },
  customMenu: { position: "absolute", left: 0, right: 0, backgroundColor: "#FFFFFF", borderTopWidth: 0.5, borderTopColor: "#EBEBEB" },
  customRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 12 },
  customInput: { flex: 1, height: 40, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#F7F7F7", color: colors.text, fontSize: 14, lineHeight: 22 },
  confirmQuantity: { minHeight: 24, minWidth: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.brand },
  confirmQuantityText: { color: "#FFFFFF", fontSize: 12, lineHeight: 18 },
});
