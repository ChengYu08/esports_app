import { ChevronDown16Regular, ChevronRight16Regular, GiftRegular } from "@fluentui/react-native-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from "react";
import { ActivityIndicator, BackHandler, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";

import { colors } from "@/shared/theme/tokens";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { CachedImage } from "@/shared/ui/CachedImage";
import { showToast } from "@/shared/ui/app-toast";
import { fetchGiftBalance, fetchPrivateGiftShop, GiftSendRejectedError, MAX_GIFT_QUANTITY, sendPrivateGift } from "../gift.api";
import {
  getMockPrivateGiftShop,
  PRIVATE_GIFT_MOCK_ENABLED,
  sendMockPrivateGift,
  takeMockGiftOffSale,
  type MockGiftMessage,
  useMockGiftBalance,
} from "../gift.mock";

const diamondIcon = require("../../../../assets/mine/star-recharge-diamond-3f6fcf.png");
const BACKPACK = { categoryId: "backpack", name: "背包", gifts: [] };

export type PrivateGiftSheetHandle = { dismiss: () => void };

type PrivateGiftSheetProps = {
  ref?: Ref<PrivateGiftSheetHandle>;
  active: boolean;
  token: string;
  senderId: string;
  senderName: string;
  receiverId: string;
  receiverName: string;
  onClose: () => void;
  onRecharge: () => void;
  onSent: (message?: MockGiftMessage) => void;
};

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
  const [mockShop, setMockShop] = useState(() => PRIVATE_GIFT_MOCK_ENABLED ? getMockPrivateGiftShop() : null);
  const [giftId, setGiftId] = useState<string | null>(null);
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [quantityOpen, setQuantityOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [customQuantity, setCustomQuantity] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<{ message: string; recharge?: boolean } | null>(null);
  const sendingRef = useRef(false);
  const mockBalance = useMockGiftBalance(senderId);

  const shop = useQuery({
    queryKey: ["gift", "shop", "IM", token],
    queryFn: () => fetchPrivateGiftShop(token),
    enabled: active && !PRIVATE_GIFT_MOCK_ENABLED,
    retry: false,
  });
  const wallet = useQuery({
    queryKey: ["gift", "balance", token],
    queryFn: () => fetchGiftBalance(token),
    enabled: active && !PRIVATE_GIFT_MOCK_ENABLED,
    retry: false,
  });
  const catalog = mockShop ?? shop.data;
  const balance = PRIVATE_GIFT_MOCK_ENABLED ? mockBalance : wallet.data;
  const tabs = [...(catalog?.categories ?? []), BACKPACK];
  const category = tabs.find((item) => item.categoryId === categoryId) ?? catalog?.categories[0];
  const isBackpack = category === BACKPACK;
  const gifts = category?.gifts ?? [];
  const gift = giftId === null ? gifts[0] : gifts.find((item) => item.giftId === giftId);
  const quantities = catalog?.quantities ?? [];
  const total = gift ? gift.price * selectedQuantity : 0;
  const gridHeight = Math.min(200, height * 0.30);
  const requestKey = gift ? `${gift.giftId}:${selectedQuantity}` : "";
  const needsRecharge = balance !== undefined && balance < total && !pendingRequests.has(requestKey);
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
    void queryClient.invalidateQueries({ queryKey: ["gift", "balance", token] });
    void queryClient.invalidateQueries({ queryKey: ["pay", "starBalance", token] });
  }

  async function send() {
    if (!active || !gift || !Number.isSafeInteger(total) || sendingRef.current) {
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
        recharge();
        return;
      }
    }
    const requestNo = existingRequest ?? randomUUID();
    requests.current.set(requestKey, requestNo);
    sendingRef.current = true;
    setSending(true);
    let message: MockGiftMessage | undefined;
    try {
      const action = { giftId: gift.giftId, receiverId, quantity: selectedQuantity, requestNo };
      if (PRIVATE_GIFT_MOCK_ENABLED) {
        message = sendMockPrivateGift({ ...action, senderId, senderName, receiverName });
      } else {
        await sendPrivateGift(token, action);
      }
    } catch (error) {
      sendingRef.current = false;
      setSending(false);
      if (error instanceof GiftSendRejectedError) {
        requests.current.delete(requestKey);
        setPrompt({ message: error.message, recharge: error.insufficientBalance });
        if (error.giftUnavailable) {
          setGiftId(gift.giftId);
          if (PRIVATE_GIFT_MOCK_ENABLED) {
            setMockShop(getMockPrivateGiftShop());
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
    onSent(message);
    onClose();
    if (!PRIVATE_GIFT_MOCK_ENABLED) {
      showToast("赠送成功");
    }
  }

  const sendDisabled = sending || !gift || !Number.isSafeInteger(total);
  const emptyText = isBackpack
    ? "背包暂无礼物"
    : catalog && !catalog.enabled
      ? "礼物商店暂未开放"
      : "暂无可赠送的礼物";

  return (
    <View style={styles.sheet}>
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
              <Text style={[styles.tabText, item === category && styles.activeTab]}>{item.name}</Text>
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
            <Text style={styles.balance}>{balance === undefined ? "--" : formatDiamonds(balance)}</Text>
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
          <View style={styles.empty}><Text style={styles.emptyText}>{emptyText}</Text></View>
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
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}，${item.price}钻石`}
                    accessibilityState={{ selected }}
                    disabled={sending}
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
                    style={[styles.gift, selected && styles.selectedGift]}
                  >
                    {imageSource ? (
                      <CachedImage contentFit="contain" source={imageSource} style={styles.giftImage} />
                    ) : (
                      <View style={styles.missingImage}><GiftRegular color={colors.brand} width={30} height={30} /></View>
                    )}
                    {item.tagImageUrl ? (
                      <CachedImage contentFit="contain" source={{ uri: item.tagImageUrl }} style={styles.tag} />
                    ) : null}
                    <Text numberOfLines={1} style={styles.giftName}>{item.name}</Text>
                    <View style={styles.price}>
                      <Text numberOfLines={1} style={styles.priceText}>{formatDiamonds(item.price)}</Text>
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
      <View pointerEvents="box-none" style={styles.footer}>
        <View pointerEvents="none" style={styles.total}>
          <Text style={styles.totalLabel}>合计</Text>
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
            <Text style={styles.quantityText}>{selectedQuantity}</Text>
            <ChevronDown16Regular color={colors.textMuted} width={12} height={12} />
          </Pressable>
          <Pressable
            accessibilityLabel={needsRecharge ? "充值后赠送" : "赠送礼物"}
            accessibilityRole="button"
            disabled={sendDisabled}
            onPress={send}
            style={[styles.send, sendDisabled && styles.sendDisabled]}
          >
            <Text style={styles.sendText}>{sending ? "赠送中" : needsRecharge ? "充值后赠送" : "赠送"}</Text>
          </Pressable>
        </View>
      </View>
      {quantityOpen ? (
        <View style={[styles.quantityMenu, customQuantity !== null && styles.customMenu]}>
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
                  style={styles.quantityOption}
                >
                  <Text style={[styles.quantityText, value === selectedQuantity && styles.retry]}>{value}</Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" onPress={() => setCustomQuantity(String(selectedQuantity))} style={styles.quantityOption}>
                <Text style={styles.quantityText}>自定义</Text>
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
                <Text style={styles.retry}>确定</Text>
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
  customMenu: { width: 188 },
  customRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12 },
  customInput: { flex: 1, height: 44, color: colors.text, fontSize: 16 },
  confirmQuantity: { minHeight: 44, justifyContent: "center", paddingLeft: 12 },
});
