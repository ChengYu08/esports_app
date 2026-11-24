import { useAuthStore } from "@esports/auth";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChevronRight16Regular, Dismiss24Regular, Gift24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/shared/theme/tokens";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { fetchGiftReceipts, fetchGiftWall, fetchGiftWallDetail, nextGiftPage, type GiftReceipt, type ShopGift } from "../gift.api";
import { getMockGiftWall, getMockGiftWallCatalog, MOCK_PROFILE_GIFT_RECEIPTS, PRIVATE_GIFT_MOCK_ENABLED, useGiftMockStore } from "../gift.mock";

const roomFlower = typeof __DEV__ !== "undefined" && __DEV__ ? require("../../../../assets/gift/mock-room-flower.png") as number : undefined;
const unlitFlower = typeof __DEV__ !== "undefined" && __DEV__ ? require("../../../../assets/gift/mock-room-flower-unlit.png") as number : undefined;
const unlitRose = typeof __DEV__ !== "undefined" && __DEV__ ? require("../../../../assets/gift/mock-rose-unlit.png") as number : undefined;
const diamond = require("../../../../assets/mine/star-recharge-diamond-3f6fcf.png");
const EMPTY_RECEIPTS: GiftReceipt[] = [];

function formatGiftDate(timestamp: number | undefined, withSeconds = false) {
  if (timestamp == null || !Number.isFinite(timestamp)) {
    return "-";
  }
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("/");
  const hours = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return `${day} ${hours}${withSeconds ? `:${pad(date.getSeconds())}` : ""}`;
}

export function ProfileGiftWall({ userId, isMine }: { userId: string; isMine: boolean }) {
  const localReceipts = useGiftMockStore((state) => state.receiptsByUser[userId] ?? EMPTY_RECEIPTS);
  const receipts = useMemo(() => [...MOCK_PROFILE_GIFT_RECEIPTS, ...localReceipts], [localReceipts]);
  const unavailableGiftIds = useGiftMockStore((state) => state.unavailableGiftIds);
  const catalog = useMemo(() => getMockGiftWallCatalog(unavailableGiftIds), [unavailableGiftIds]);
  const mockWall = useMemo(() => PRIVATE_GIFT_MOCK_ENABLED ? getMockGiftWall(receipts, catalog) : null, [receipts, catalog]);
  const [openedGiftId, setOpenedGiftId] = useState<string | null>(null);
  const [historyVisible, setHistoryVisible] = useState(false);
  const token = useAuthStore((state) => state.accessToken);
  const wall = useQuery({
    queryKey: ["gift", "wall", userId, token],
    queryFn: ({ signal }) => fetchGiftWall(userId, token, signal),
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && Boolean(userId),
  });
  const detail = useQuery({
    queryKey: ["gift", "wall", userId, token, "detail", openedGiftId],
    queryFn: ({ signal }) => fetchGiftWallDetail(userId, openedGiftId!, token, signal),
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && Boolean(openedGiftId),
  });
  const history = useInfiniteQuery({
    queryKey: ["gift", "received", token],
    queryFn: ({ pageParam, signal }) => fetchGiftReceipts(token!, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: nextGiftPage,
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && historyVisible && isMine && Boolean(token),
  });
  const lit = mockWall?.lit ?? wall.data?.gifts.filter((item) => item.lit) ?? [];
  const unlit = mockWall?.unlit ?? wall.data?.gifts.filter((item) => !item.lit).map((item) => item.gift) ?? [];
  const openedGift = openedGiftId ? detail.data ?? lit.find(({ gift }) => gift.giftId === openedGiftId) : undefined;
  const historyRows = PRIVATE_GIFT_MOCK_ENABLED ? receipts : history.data?.pages.flatMap((page) => page.records ?? []) ?? [];
  const litCount = wall.data?.litGiftCount ?? lit.length;
  const unlitCount = wall.data ? Math.max(0, wall.data.totalGiftCount - litCount) : unlit.length;
  function loadMoreHistory() {
    if (history.hasNextPage && !history.isFetching) {
      history.fetchNextPage();
    }
  }
  const closeDetail = () => setOpenedGiftId(null);
  const closeHistory = () => setHistoryVisible(false);

  return (
    <View style={styles.wall}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>已点亮 <Text style={styles.count}>{litCount}</Text></Text>
        {isMine ? (
          <Pressable accessibilityRole="button" onPress={() => setHistoryVisible(true)} style={styles.historyLink}>
            <Text style={styles.historyLinkText}>收礼记录</Text>
            <ChevronRight16Regular color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {wall.isError ? (
        <Pressable accessibilityRole="button" onPress={() => wall.refetch()}>
          <Text style={styles.empty}>礼物墙加载失败，点击重试</Text>
        </Pressable>
      ) : wall.isLoading ? (
        <Text style={styles.empty}>礼物墙加载中…</Text>
      ) : lit.length ? (
        <View style={styles.grid}>
          {lit.map(({ gift, quantity }) => (
            <View key={gift.giftId} style={styles.cell}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${gift.name}，已收到${quantity}份`} onPress={() => setOpenedGiftId(gift.giftId)} style={styles.card}>
                <GiftImage gift={gift} size={60} />
                <Text numberOfLines={1} style={styles.cardName}>{gift.name}</Text>
                <Text style={styles.cardCount}>×{quantity}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>暂无已点亮的礼物</Text>
      )}
      <View style={[styles.sectionHeader, styles.unlitHeader]}>
        <Text style={styles.sectionTitle}>未点亮 <Text style={styles.count}>{unlitCount}</Text></Text>
      </View>
      <View style={styles.grid}>
        {unlit.map((gift) => (
          <View key={gift.giftId} style={styles.cell}>
            <View style={styles.card}>
              <GiftImage gift={gift} size={60} unlit />
              <Text numberOfLines={1} style={[styles.cardName, styles.unlitName]}>{gift.name}</Text>
            </View>
          </View>
        ))}
      </View>
      {openedGift ? (
        <Modal transparent animationType="fade" onRequestClose={closeDetail} visible>
          <View style={styles.detailBackdrop}>
            <Pressable accessibilityLabel="关闭礼物详情" style={StyleSheet.absoluteFill} onPress={closeDetail} />
            <View style={styles.detailCard}>
              <LinearGradient colors={["#F4E5E1", "#FFFFFF"]} style={styles.detailGradient} />
              <Pressable accessibilityRole="button" accessibilityLabel="关闭详情" hitSlop={8} style={styles.detailClose} onPress={closeDetail}>
                <Dismiss24Regular color={colors.textMuted} />
              </Pressable>
              <GiftImage gift={openedGift.gift} size={120} />
              <Text style={styles.detailName}>{openedGift.gift.name}</Text>
              <View style={styles.inline}>
                <Text style={styles.detailLabel}>{openedGift.gift.price}</Text>
                <Image source={diamond} style={styles.diamond} />
                <Text style={styles.detailLabel}>/ 份</Text>
              </View>
              <View style={styles.detailStats}>
                <View style={styles.statRow}>
                  <Text style={styles.detailLabel}>累计收到数量</Text>
                  <Text style={styles.statValue}>{openedGift.quantity} 份</Text>
                </View>
                <View style={styles.statRow}>
                  <Text style={styles.detailLabel}>首次点亮时间</Text>
                  <Text style={styles.statValue}>{formatGiftDate(openedGift.firstLitAt)}</Text>
                </View>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {isMine ? (
        <GiftHistorySheet
          receipts={historyRows} visible={historyVisible} onClose={closeHistory}
          onEndReached={loadMoreHistory}
          emptyMessage={history.isError ? "收礼记录加载失败" : history.isLoading ? "加载中…" : "暂无收礼记录"}
          onRetry={history.isError ? () => history.refetch() : undefined}
        />
      ) : null}
    </View>
  );
}

function GiftImage({ gift, size, unlit = false }: { gift: ShopGift; size: number; unlit?: boolean }) {
  const source = unlit && gift.iconAsset
    ? gift.iconAsset === roomFlower ? unlitFlower : unlitRose
    : gift.iconAsset ?? (gift.iconUrl ? { uri: gift.iconUrl } : undefined);
  if (!source) {
    return <Gift24Regular width={size} height={size} color={unlit ? colors.textMuted : colors.brand} />;
  }
  return <Image source={source} contentFit="contain" style={{ width: size, height: size }} />;
}

function GiftHistorySheet({
  receipts, visible, onClose, onEndReached, emptyMessage, onRetry,
}: {
  receipts: GiftReceipt[]; visible: boolean; onClose: () => void; onEndReached: () => void;
  emptyMessage: string; onRetry?: () => void;
}) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const history = useMemo(() => [...receipts].sort((left, right) => right.sentAt - left.sentAt), [receipts]);
  return (
    <BottomSheet visible={visible} onClose={onClose} contentStyle={[styles.historySheet, { height: height * 0.85 }]}>
      <View style={styles.historyHeader}>
        <Text style={styles.historyTitle}>收礼记录</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="关闭收礼记录" hitSlop={8} onPress={onClose}>
          <Dismiss24Regular color={colors.textMuted} />
        </Pressable>
      </View>
      <FlatList
        data={history}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.historyList, { paddingBottom: Math.max(16, insets.bottom) }]}
        onEndReached={onEndReached}
        ListEmptyComponent={onRetry ? (
          <Pressable accessibilityRole="button" onPress={onRetry}><Text style={styles.empty}>{emptyMessage}，点击重试</Text></Pressable>
        ) : <Text style={styles.empty}>{emptyMessage}</Text>}
        renderItem={({ item }) => (
          <View style={styles.historyCard}>
            <GiftImage gift={item.gift} size={60} />
            <View style={styles.historyInfo}>
              <Text style={styles.historySender}>{item.sender.nickname} 送出 {item.gift.name}</Text>
              <View style={styles.inline}>
                <Text style={styles.detailLabel}>
                  {item.quantity > 1 ? `数量 ${item.quantity}  |  ` : ""}价值 {item.value ?? item.gift.price * item.quantity}
                </Text>
                <Image source={diamond} style={styles.diamond} />
              </View>
              <Text style={styles.historyMeta}>{item.source}　{formatGiftDate(item.sentAt, true)}</Text>
            </View>
          </View>
        )}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  wall: { flexGrow: 1, backgroundColor: colors.surface, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  sectionHeader: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: colors.text },
  count: { color: colors.textSecondary },
  historyLink: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 40 },
  historyLinkText: { color: colors.textSecondary, fontSize: 14, lineHeight: 22, fontWeight: "500" },
  unlitHeader: { marginTop: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  cell: { width: "33.333%", paddingHorizontal: 4, paddingBottom: 8 },
  card: { paddingVertical: 12, paddingHorizontal: 4, backgroundColor: "#E8E8EA", borderRadius: 12, alignItems: "center", minHeight: 112 },
  cardName: { fontSize: 14, lineHeight: 22, color: colors.text, marginTop: 4, maxWidth: "100%" },
  cardCount: { fontSize: 12, lineHeight: 18, color: colors.textSecondary },
  unlitName: { color: colors.textMuted },
  empty: { color: colors.textMuted, fontSize: 14, lineHeight: 22, textAlign: "center", paddingVertical: 24 },
  detailBackdrop: { flex: 1, padding: 24, backgroundColor: "#000000B3", alignItems: "center", justifyContent: "center" },
  detailCard: { width: "100%", maxWidth: 310, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 24, alignItems: "center", backgroundColor: colors.surface, overflow: "hidden" },
  detailGradient: { position: "absolute", top: 0, left: 0, right: 0, height: 192 },
  detailClose: { position: "absolute", top: 12, right: 12, zIndex: 1 },
  detailName: { color: colors.text, fontSize: 16, fontWeight: "500", lineHeight: 24, marginTop: 4 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" },
  detailLabel: { color: colors.textSecondary, fontSize: 14, lineHeight: 22 },
  diamond: { width: 13, height: 13 },
  detailStats: { alignSelf: "stretch", marginTop: 24, paddingTop: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 6 },
  statRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  statValue: { color: colors.text, fontSize: 14, lineHeight: 22 },
  historySheet: { backgroundColor: colors.surface, borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: "hidden" },
  historyHeader: { minHeight: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  historyTitle: { color: colors.text, fontSize: 16, lineHeight: 24, fontWeight: "600" },
  historyList: { paddingHorizontal: 16, gap: 8 },
  historyCard: { flexDirection: "row", alignItems: "center", borderRadius: 8, backgroundColor: "#F4F4F6", padding: 16, gap: 16 },
  historyInfo: { flex: 1, minWidth: 0, gap: 4 },
  historySender: { color: colors.text, fontSize: 16, lineHeight: 24 },
  historyMeta: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
});
