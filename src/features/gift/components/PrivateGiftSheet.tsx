import { Checkmark16Regular, ChevronDown16Regular, ChevronRight16Regular, GiftRegular } from "@fluentui/react-native-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { ActivityIndicator, AppState, BackHandler, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";

import { colors } from "@/shared/theme/tokens";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { CachedImage } from "@/shared/ui/CachedImage";
import { showToast } from "@/shared/ui/app-toast";
import { fetchGiftShop, fetchGiftWallet, GIFT_WALLET_QUERY, GiftSendRejectedError, MAX_GIFT_QUANTITY, roomGiftMessageId, sendGift, sendPrivateGift, type RoomGiftOrder } from "../gift.api";
import {
  getMockChannelGiftShop,
  getMockPrivateGiftShop,
  getMockRoomGiftShop,
  PRIVATE_GIFT_MOCK_ENABLED,
  sendMockPrivateGift,
  sendMockRoomGift,
  takeMockGiftOffSale,
  type MockGiftMessage,
  type RoomGiftRecipient,
  useMockGiftBalance,
} from "../gift.mock";

const diamondIcon = require("../../../../assets/mine/star-recharge-diamond-3f6fcf.png");
const BACKPACK = { categoryId: "backpack", name: "背包", gifts: [] };
const ROOM_GIFT_LONG_PRESS_MS = 450;
const ROOM_GIFT_REPEAT_MS = 500;

export type PrivateGiftSheetHandle = { dismiss: () => void };

type RoomGiftPanelOptions = {
  key: string;
  roomId: string;
  source: "ROOM_BAR" | "ROOM_MEMBER_CARD";
  recipients: RoomGiftRecipient[];
  recipientBar: ReactNode;
  senderAvatar?: string;
  bottomInset: number;
  channel?: boolean;
  giftOriginRef?: Ref<View>;
  onSent: (order: RoomGiftOrder) => void;
};

type PrivateGiftSheetProps = {
  ref?: Ref<PrivateGiftSheetHandle>;
  active: boolean;
  token: string;
  senderId: string;
  senderName: string;
  onClose: () => void;
  onRecharge: () => void;
} & (
  | { room?: undefined; receiverId: string; receiverName: string; source?: "IM_SESSION" | "PERSONAL_HOME"; onSent: (message?: MockGiftMessage) => void }
  | { room: RoomGiftPanelOptions; source?: undefined; receiverId?: undefined; receiverName?: undefined; onSent?: undefined }
);

function formatDiamonds(value: number) {
  return value.toLocaleString("zh-CN", { maximumFractionDigits: 8, useGrouping: false });
}

export function PrivateGiftSheet({ visible = true, ...props }: PrivateGiftSheetProps & { visible?: boolean }) {
  const requests = useRef(new Map<string, string>());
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
  requests,
  pendingRequests,
  setPendingRequests,
}: PrivateGiftSheetProps & {
  requests: RefObject<Map<string, string>>;
  pendingRequests: ReadonlySet<string>;
  setPendingRequests: (keys: ReadonlySet<string>) => void;
}) {
  const { height } = useWindowDimensions();
  const queryClient = useQueryClient();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const getMockShop = room?.channel ? getMockChannelGiftShop : room ? getMockRoomGiftShop : getMockPrivateGiftShop;
  const [mockShop, setMockShop] = useState(() => PRIVATE_GIFT_MOCK_ENABLED ? getMockShop() : null);
  const [giftId, setGiftId] = useState<string | null>(null);
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [quantityOpen, setQuantityOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const [customQuantity, setCustomQuantity] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<{ message: string; recharge?: boolean } | null>(null);
  const sendingRef = useRef(false);
  const roomGiftPress = useRef<"tap" | "holding" | "held">("tap");
  const mockBalance = useMockGiftBalance(senderId);

  const shopType = room ? "ROOM" : "IM";
  const shop = useQuery({
    queryKey: ["gift", "shop", shopType, token],
    queryFn: ({ signal }) => fetchGiftShop(token, shopType, signal),
    enabled: active && !PRIVATE_GIFT_MOCK_ENABLED,
    retry: false,
  });
  const wallet = useQuery({
    queryKey: [...GIFT_WALLET_QUERY, token],
    queryFn: ({ signal }) => fetchGiftWallet(token, signal),
    select: (value) => value.diamondBalance,
    enabled: active && !PRIVATE_GIFT_MOCK_ENABLED,
    retry: false,
  });
  const catalog = mockShop ?? shop.data;
  const balance = PRIVATE_GIFT_MOCK_ENABLED ? mockBalance : wallet.data;
  const tabs = [...(catalog?.categories ?? []), BACKPACK];
  const category = tabs.find((item) => item.categoryId === categoryId) ?? catalog?.categories[0];
  const isBackpack = category === BACKPACK;
  const gifts = category?.gifts ?? [];
  const defaultGift = gifts.find((item) => !item.memberExclusiveLabel);
  const gift = giftId === null ? defaultGift : gifts.find((item) => item.giftId === giftId && !item.memberExclusiveLabel);
  const quantities = catalog?.quantities ?? [];
  const recipientCount = room?.recipients.length ?? 1;
  const total = gift ? gift.price * selectedQuantity * recipientCount : 0;
  const gridHeight = room?.channel ? Math.min(224, height * 0.28) : Math.min(room ? 224 : 200, height * 0.30);
  const recipientKey = room ? [room.roomId, room.source, ...room.recipients.map(({ userId }) => userId).sort()].join(":") : `${source ?? "IM_SESSION"}:${receiverId}`;
  const requestKey = gift ? `${gift.giftId}:${selectedQuantity}:${recipientKey}` : "";
  const needsRecharge = balance !== undefined && balance < total && !pendingRequests.has(requestKey);
  const canRepeat = Boolean(room && active && !prompt && gift && recipientCount
    && balance !== undefined && balance >= total && Number.isSafeInteger(total));
  const customValue = Number(customQuantity);
  const customValid = customQuantity !== null && /^[0-9]+$/.test(customQuantity)
    && Number.isInteger(customValue) && customValue >= 1 && customValue <= MAX_GIFT_QUANTITY;

  const closeQuantities = useCallback(() => {
    if (customQuantity !== null) {
      Keyboard.dismiss();
    }
    setQuantityOpen(false);
    setCustomQuantity(null);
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
    if (PRIVATE_GIFT_MOCK_ENABLED) {
      return;
    }
    void queryClient.invalidateQueries({ queryKey: [...GIFT_WALLET_QUERY, token] });
    void queryClient.invalidateQueries({ queryKey: ["gift", "wallet-details", token] });
    void queryClient.invalidateQueries({ queryKey: ["pay", "starBalance", token] });
  }

  const stopRepeating = useCallback(() => {
    if (roomGiftPress.current === "holding") {
      roomGiftPress.current = "held";
      setRepeating(false);
    }
  }, []);

  async function send(fromHold: boolean) {
    if (!active || !gift || !recipientCount || !Number.isSafeInteger(total) || sendingRef.current) {
      return;
    }
    closeQuantities();
    const existingRequest = requests.current.get(requestKey);
    // 响应丢失后用同一请求号核对订单，即使第一次扣款后余额已不足。
    if (!existingRequest) {
      if (balance === undefined) {
        setPrompt({ message: "钻石余额暂不可用，请刷新后重试" });
        return;
      }
      if (needsRecharge) {
        if (fromHold) {
          stopRepeating();
        } else {
          recharge();
        }
        return;
      }
    }
    const requestNo = existingRequest ?? randomUUID();
    requests.current.set(requestKey, requestNo);
    sendingRef.current = true;
    setSending(true);
    let message: MockGiftMessage | undefined;
    let roomOrder: RoomGiftOrder | undefined;
    try {
      const action = { giftId: gift.giftId, quantity: selectedQuantity, requestNo };
      if (room && PRIVATE_GIFT_MOCK_ENABLED) {
        roomOrder = await Promise.resolve(sendMockRoomGift({
          ...action,
          roomKey: room.key,
          channel: room.channel,
          sender: { userId: senderId, nickname: senderName, avatar: room.senderAvatar },
          recipients: room.recipients,
        }));
      } else if (room) {
        const recipients = room.recipients;
        const sent = await sendGift(token, {
          ...action, shopType: "ROOM", roomId: room.roomId, source: room.source,
          receiverIds: recipients.map(({ userId }) => userId),
        });
        roomOrder = {
          id: roomGiftMessageId(requestNo), sender: { userId: senderId, nickname: senderName, avatar: room.senderAvatar },
          recipients: recipients.filter(({ userId }) => sent.has(userId)), gift, quantity: selectedQuantity, sentAt: Date.now(),
        };
        if (sent.size < recipients.length) {
          stopRepeating();
          setPrompt({ message: `已成功赠送给${sent.size}人，${recipients.length - sent.size}人赠送失败` });
        }
        void queryClient.invalidateQueries({ queryKey: ["gift", "room-records", room.roomId, token] });
      } else if (PRIVATE_GIFT_MOCK_ENABLED) {
        message = sendMockPrivateGift({ ...action, receiverId, senderId, senderName, receiverName });
      } else {
        const orderId = await sendPrivateGift(token, source === "PERSONAL_HOME" ? { ...action, receiverId, source } : { ...action, receiverId });
        if (orderId) {
          const now = new Date();
          message = {
            id: `gift-order-${orderId}`, kind: "gift", status: "sent", isMine: true, senderName, receiverName, giftName: gift.name,
            iconUrl: gift.iconUrl || gift.staticResourceUrl, quantity: selectedQuantity, sentAt: now.getTime(),
            time: now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
          };
        }
        void queryClient.invalidateQueries({ queryKey: ["gift", "wall", receiverId] });
      }
    } catch (error) {
      sendingRef.current = false;
      setSending(false);
      if (fromHold) {
        stopRepeating();
      }
      if (error instanceof GiftSendRejectedError) {
        requests.current.delete(requestKey);
        if (!fromHold || !error.insufficientBalance) {
          setPrompt({ message: error.message, recharge: error.insufficientBalance });
        }
        if (error.giftUnavailable) {
          setGiftId(gift.giftId);
          if (PRIVATE_GIFT_MOCK_ENABLED) {
            setMockShop(getMockShop());
          } else {
            shop.refetch();
          }
        }
        if (error.insufficientBalance) {
          refreshBalance();
        }
      } else {
        setPrompt({ message: "暂未确认送礼结果，再次赠送相同礼物和数量会自动核对这笔请求" });
      }
      setPendingRequests(new Set(requests.current.keys()));
      return;
    }
    requests.current.delete(requestKey);
    setPendingRequests(new Set(requests.current.keys()));
    refreshBalance();
    if (room && roomOrder) {
      sendingRef.current = false;
      setSending(false);
      room.onSent(roomOrder);
      return;
    }
    onSent?.(message);
    onClose();
    if (!PRIVATE_GIFT_MOCK_ENABLED) {
      showToast("赠送成功");
    }
  }

  function beginGiftPress() {
    roomGiftPress.current = "tap";
  }

  function sendOnce() {
    if (roomGiftPress.current === "tap") {
      return send(false);
    }
  }

  function startRepeating() {
    // 一次长按已经消费了点击，避免松手产生额外订单。
    roomGiftPress.current = "held";
    if (!canRepeat || AppState.currentState !== "active" || sendingRef.current) {
      return;
    }
    roomGiftPress.current = "holding";
    setRepeating(true);
    return send(true);
  }

  const repeatSend = useEffectEvent(() => {
    if (roomGiftPress.current !== "holding") {
      return;
    }
    if (!canRepeat) {
      stopRepeating();
      return;
    }
    send(true);
  });

  useEffect(() => {
    if (!repeating) {
      return;
    }
    const timer = setInterval(() => repeatSend(), ROOM_GIFT_REPEAT_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        stopRepeating();
      }
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [repeating, stopRepeating]);

  const sendDisabled = (sending && !repeating) || !gift || !recipientCount || !Number.isSafeInteger(total);
  const sendLabel = !recipientCount ? "请选择收礼人" : needsRecharge ? "充值后赠送" : repeating ? "连送中" : sending ? "赠送中" : "赠送";
  const quantityOptionStyle = room?.channel ? [styles.quantityOption, styles.channelQuantityOption] : styles.quantityOption;
  const emptyText = isBackpack
    ? "背包暂无礼物"
    : catalog && !catalog.enabled
      ? "礼物商店暂未开放"
      : "暂无可赠送的礼物";

  return (
    <View style={[styles.sheet, room && [styles.roomSheet, { paddingBottom: Math.max(room.channel ? 6 : 12, room.bottomInset) }], room?.channel && styles.channelSheet]}>
      {room?.recipientBar}
      <View style={styles.header}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsScroll} contentContainerStyle={styles.tabs}>
          {tabs.map((item) => (
            <Pressable
              key={item.categoryId}
              accessibilityRole="tab"
              accessibilityState={{ selected: item === category }}
              disabled={sending}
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
          {!PRIVATE_GIFT_MOCK_ENABLED && wallet.isError ? (
            <Pressable accessibilityRole="button" disabled={sending} onPress={() => wallet.refetch()}>
              <Text style={styles.retry}>刷新余额</Text>
            </Pressable>
          ) : (
            <Text style={[styles.balance, room && styles.roomText]}>{balance === undefined ? "--" : formatDiamonds(balance)}</Text>
          )}
          <CachedImage source={diamondIcon} style={styles.balanceDiamond} />
          <Pressable
            accessibilityLabel={PRIVATE_GIFT_MOCK_ENABLED ? "模拟充值" : "充值"}
            accessibilityRole="button"
            disabled={sending}
            onPress={recharge}
            style={styles.recharge}
          >
            <Text style={styles.rechargeText}>充值</Text>
            <ChevronRight16Regular color={colors.brand} width={12} height={12} />
          </Pressable>
        </View>
      </View>

      <View style={{ height: gridHeight, flexShrink: 1 }}>
        {!isBackpack && !PRIVATE_GIFT_MOCK_ENABLED && shop.isPending ? (
          <View style={styles.empty}><ActivityIndicator color={colors.brand} /></View>
        ) : !isBackpack && !PRIVATE_GIFT_MOCK_ENABLED && shop.isError && !catalog ? (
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
              const imageUrl = item.iconUrl || item.staticResourceUrl;
              const imageSource = item.iconAsset ?? (imageUrl ? { uri: imageUrl } : undefined);
              return (
                <View style={styles.cell}>
                  <Pressable
                    ref={selected ? room?.giftOriginRef : undefined}
                    collapsable={selected && room?.giftOriginRef ? false : undefined}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}，${item.price}钻石${item.memberExclusiveLabel ? `，${item.memberExclusiveLabel}` : ""}`}
                    accessibilityState={{ selected, disabled: Boolean(item.memberExclusiveLabel) || sending }}
                    disabled={sending || Boolean(item.memberExclusiveLabel)}
                    onPress={() => {
                      setGiftId(item.giftId);
                      closeQuantities();
                    }}
                    onLongPress={PRIVATE_GIFT_MOCK_ENABLED ? () => {
                      setGiftId(item.giftId);
                      closeQuantities();
                      takeMockGiftOffSale(item.giftId);
                      showToast(`已模拟下架「${item.name}」`);
                    } : undefined}
                    style={[styles.gift, selected && styles.selectedGift, item.memberExclusiveLabel && styles.lockedGift]}
                  >
                    {imageSource ? (
                      <CachedImage contentFit="contain" source={imageSource} style={styles.giftImage} />
                    ) : (
                      <View style={styles.missingImage}><GiftRegular color={colors.brand} width={30} height={30} /></View>
                    )}
                    {item.tagImageUrl ? (
                      <CachedImage contentFit="contain" source={{ uri: item.tagImageUrl }} style={styles.tag} />
                    ) : null}
                    {item.memberExclusiveLabel ? <Text style={styles.exclusiveTag}>{item.memberExclusiveLabel}</Text> : null}
                    <Text numberOfLines={1} style={[styles.giftName, room && styles.roomText]}>{item.name}</Text>
                    <View style={styles.price}>
                      <Text numberOfLines={1} style={[styles.priceText, room && styles.roomMuted]}>{formatDiamonds(item.price)}</Text>
                      <CachedImage source={diamondIcon} style={styles.priceDiamond} />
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
      <View pointerEvents="box-none" style={[styles.footer, room && styles.roomFooter]}>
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
            disabled={!gift || sending}
            onPress={quantityOpen ? closeQuantities : () => setQuantityOpen(true)}
            style={styles.quantity}
          >
            <Text style={[styles.quantityText, room && styles.roomText]}>{selectedQuantity}</Text>
            <ChevronDown16Regular color={colors.textMuted} width={12} height={12} />
          </Pressable>
          <Pressable
            accessibilityLabel={sendLabel === "赠送" ? "赠送礼物" : sendLabel}
            accessibilityRole="button"
            accessibilityState={{ busy: sending || repeating }}
            disabled={sendDisabled}
            onPress={sendOnce}
            onPressIn={room ? beginGiftPress : undefined}
            onLongPress={room ? startRepeating : undefined}
            onPressOut={room ? stopRepeating : undefined}
            delayLongPress={room ? ROOM_GIFT_LONG_PRESS_MS : undefined}
            style={[styles.send, sendDisabled && styles.sendDisabled]}
          >
            <Text style={styles.sendText}>{sendLabel}</Text>
          </Pressable>
        </View>
      </View>
      {quantityOpen ? (
        <View style={[
          styles.quantityMenu,
          room && [styles.roomQuantityMenu, { bottom: Math.max(room.channel ? 6 : 12, room.bottomInset) + 45 }],
          room?.channel && styles.channelQuantityMenu,
          customQuantity !== null && styles.customMenu,
          customQuantity !== null && room?.channel && styles.channelCustomMenu,
        ]}>
          {customQuantity === null ? (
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
                  style={quantityOptionStyle}
                >
                  <Text style={[styles.quantityText, room && styles.roomText, !room?.channel && value === selectedQuantity && styles.retry]}>{value}</Text>
                  {room?.channel && value === selectedQuantity ? <Checkmark16Regular color={colors.brand} /> : null}
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" onPress={() => setCustomQuantity(String(selectedQuantity))} style={quantityOptionStyle}>
                <Text style={[styles.quantityText, room && styles.roomText]}>自定义</Text>
              </Pressable>
            </ScrollView>
          ) : (
            <View style={styles.customRow}>
              <TextInput
                autoFocus
                selectTextOnFocus
                accessibilityLabel="自定义赠送数量"
                keyboardType="number-pad"
                placeholder="1–9999"
                placeholderTextColor={room ? "#A6A6AD" : undefined}
                value={customQuantity}
                onChangeText={setCustomQuantity}
                onSubmitEditing={confirmCustomQuantity}
                style={[styles.customInput, room && !room.channel && styles.roomText]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="确认数量"
                disabled={!customValid}
                onPress={confirmCustomQuantity}
                style={[styles.confirmQuantity, room?.channel && styles.channelConfirmQuantity, !customValid && styles.sendDisabled]}
              >
                <Text style={room?.channel ? styles.channelConfirmText : styles.retry}>确定</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}
      <AppPrompt
        visible={Boolean(prompt)}
        title={prompt?.recharge ? "余额不足" : "提示"}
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
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.surface, paddingBottom: 12, flexShrink: 1 },
  roomSheet: {
    borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: "rgba(37,37,42,0.89)",
    borderTopWidth: 1, borderTopColor: "#FFFFFF33",
  },
  channelSheet: { backgroundColor: "#20212AFA" },
  roomText: { color: "#FFFFFF" },
  roomMuted: { color: "#A6A6AD" },
  roomActiveTab: { color: "#FFFFFF", fontWeight: "500" },
  roomFooter: { backgroundColor: "#25252AE6" },
  roomQuantityMenu: { backgroundColor: "#34343C", borderColor: "#FFFFFF26" },
  header: { paddingTop: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  tabsScroll: { flex: 1 },
  tabs: { flexDirection: "row", gap: 20 },
  tab: { minHeight: 36, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: 14, lineHeight: 22, color: colors.textSecondary },
  activeTab: { color: colors.text, fontWeight: "500" },
  tabUnderline: { position: "absolute", bottom: 3, height: 3, width: 12, borderRadius: 2, backgroundColor: colors.brand },
  wallet: { flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 4 },
  balance: { color: colors.text, fontSize: 16, lineHeight: 22, fontVariant: ["tabular-nums"] },
  balanceDiamond: { width: 12, height: 12 },
  recharge: { paddingVertical: 8, paddingLeft: 4, flexDirection: "row", alignItems: "center", gap: 2 },
  rechargeText: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: colors.brand },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  emptyText: { fontSize: 14, color: colors.textSecondary },
  retry: { fontSize: 14, color: colors.brand },
  grid: { paddingHorizontal: 14 },
  cell: { width: "25%", paddingHorizontal: 2, paddingBottom: 4 },
  gift: { height: 94, borderRadius: 10, borderWidth: 1, borderColor: "transparent", alignItems: "center", justifyContent: "center", paddingHorizontal: 4, gap: 2 },
  selectedGift: { borderColor: colors.brand },
  lockedGift: { opacity: 0.5 },
  exclusiveTag: { position: "absolute", right: 2, top: 3, color: "#F7DFAB", fontSize: 9, lineHeight: 13 },
  giftImage: { width: 46, height: 46 },
  missingImage: { height: 46, alignItems: "center", justifyContent: "center" },
  tag: { position: "absolute", right: 3, top: 3, width: 28, height: 13 },
  giftName: { maxWidth: "100%", fontSize: 12, lineHeight: 18, fontWeight: "400", color: colors.text },
  price: { flexDirection: "row", alignItems: "center", gap: 2 },
  priceText: { flexShrink: 1, fontSize: 10, lineHeight: 14, fontWeight: "500", color: colors.textSecondary },
  priceDiamond: { width: 8, height: 8 },
  footer: { minHeight: 48, paddingTop: 8, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  total: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  totalLabel: { color: colors.textSecondary, fontSize: 14 },
  totalValue: { flexShrink: 1, color: colors.brand, fontSize: 19, lineHeight: 26, fontWeight: "700", fontVariant: ["tabular-nums"] },
  totalDiamond: { width: 14, height: 14 },
  controls: { height: 36, flexDirection: "row", borderRadius: 18, borderWidth: 1, borderColor: colors.brand, overflow: "hidden" },
  quantity: { minWidth: 80, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 12 },
  quantityText: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: colors.text },
  send: { minWidth: 76, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, backgroundColor: colors.brand },
  sendDisabled: { opacity: 0.5 },
  sendText: { color: colors.surface, fontSize: 14, lineHeight: 22, fontWeight: "500" },
  quantityMenu: { position: "absolute", right: 16, bottom: 57, width: 126, maxHeight: 238, borderRadius: 12, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth, backgroundColor: colors.surface, boxShadow: "0 4px 16px #0000001a", overflow: "hidden" },
  quantityOption: { minHeight: 38, alignItems: "center", justifyContent: "center" },
  channelQuantityMenu: { width: 148 },
  channelQuantityOption: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16 },
  customMenu: { width: 188 },
  channelCustomMenu: { left: 0, right: 0, bottom: 0, width: "100%", borderRadius: 0, backgroundColor: "#FFF" },
  customRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12 },
  customInput: { flex: 1, height: 44, color: colors.text, fontSize: 16 },
  confirmQuantity: { minHeight: 44, justifyContent: "center", paddingLeft: 12 },
  channelConfirmQuantity: { minHeight: 26, paddingHorizontal: 12, borderRadius: 13, backgroundColor: colors.brand },
  channelConfirmText: { color: "#FFF", fontSize: 12, fontWeight: "500" },
});
