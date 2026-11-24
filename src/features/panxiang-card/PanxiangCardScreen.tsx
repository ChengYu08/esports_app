import { useAuthStore } from "@esports/auth";
import { ChevronRight16Regular, Dismiss20Regular, Info16Regular } from "@fluentui/react-native-icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { requireLogin } from "@/shared/navigation/require-login";
import { colors } from "@/shared/theme/tokens";
import { getDDinProStyle } from "@/shared/theme/typography";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/AsyncStates";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { CachedImage } from "@/shared/ui/CachedImage";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { CardPage } from "./CardPage";
import { CardTransactionSheet } from "./CardTransactionSheet";
import { CARD_QUERY_KEY, nextCardPage, panxiangCardApi, type PanxiangCard } from "./panxiang-card.api";
import { canRechargeCard, cardTextColor, diamond } from "./panxiang-card";

type CardAction = { kind: "purchase" | "recharge"; card: PanxiangCard; token: string };

const CLUB_TABS = [
  { id: "sale", label: "未购买" },
  { id: "owned", label: "已购买" },
] as const;

const DARK_CARD_GRADIENT = ["rgba(12, 17, 28, 0.86)", "rgba(12, 17, 28, 0.58)", "rgba(12, 17, 28, 0)"] as const;
const LIGHT_CARD_GRADIENT = ["rgba(255, 255, 255, 0.95)", "rgba(255, 255, 255, 0.74)", "rgba(255, 255, 255, 0)"] as const;

function cardFaceGradient(textColor: string) {
  const red = parseInt(textColor.slice(1, 3), 16);
  const green = parseInt(textColor.slice(3, 5), 16);
  const blue = parseInt(textColor.slice(5, 7), 16);
  const brightness = 0.299 * red + 0.587 * green + 0.114 * blue;
  return brightness < 128 ? LIGHT_CARD_GRADIENT : DARK_CARD_GRADIENT;
}

export default function PanxiangCardScreen() {
  const { clubId } = useLocalSearchParams<{ clubId?: string }>();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  const [tab, setTab] = useState<(typeof CLUB_TABS)[number]["id"]>("sale");
  const [action, setAction] = useState<CardAction | null>(null);
  const [introCard, setIntroCard] = useState<PanxiangCard | null>(null);
  const onSale = useQuery({
    queryKey: [...CARD_QUERY_KEY, "sale", token, clubId],
    enabled: Boolean(clubId),
    queryFn: ({ signal }) => panxiangCardApi.onSale(clubId!, token ?? undefined, signal),
  });
  const owned = useQuery({
    queryKey: [...CARD_QUERY_KEY, "owned", token, clubId],
    enabled: Boolean(token && clubId),
    queryFn: ({ signal }) => panxiangCardApi.owned(clubId!, token!, signal),
  });
  const mine = useInfiniteQuery({
    queryKey: [...CARD_QUERY_KEY, "mine", token],
    enabled: Boolean(token && !clubId),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => panxiangCardApi.myPage(pageParam, token!, signal),
    getNextPageParam: nextCardPage,
  });

  const showingSale = Boolean(clubId && tab === "sale");
  const query = clubId ? (showingSale ? onSale : owned) : mine;
  const activeCards = (owned.data ?? []).filter((card) => card.status === "ACTIVE");
  const activeIds = new Set(activeCards.map((card) => String(card.cardId)));
  const saleCards = (onSale.data ?? []).filter((card) => !activeIds.has(String(card.cardId)));
  const cards = clubId
    ? showingSale ? saleCards : activeCards
    : mine.data?.pages.flatMap((page) => page.records) ?? [];
  const title = clubId ? "盼享卡" : "我的卡券";

  function loadMore() {
    if (!clubId && mine.hasNextPage && !mine.isFetching) {
      return mine.fetchNextPage();
    }
  }

  function openAction(kind: CardAction["kind"], card: PanxiangCard) {
    if (requireLogin() && token) {
      setAction({ kind, card, token });
    }
  }

  function openRecords(card: PanxiangCard) {
    if (card.userCardId != null) {
      router.push({
        pathname: "/panxiang-card/records",
        params: { userCardId: String(card.userCardId), name: card.cardName },
      });
    }
  }

  function openClub(card: PanxiangCard) {
    const id = card.clubId ?? clubId;
    if (id) {
      router.navigate({ pathname: "/club/[id]", params: { id: String(id) } });
    }
  }

  function closeIntro() {
    setIntroCard(null);
  }

  function showRules() {
    router.push({ pathname: "/panxiang-card/protocol", params: { kind: "intro" } });
  }

  return (
    <CardPage title={title}>
      {clubId ? (
        <View style={styles.toolbar}>
          <View accessibilityRole="tablist" style={styles.tabs}>
            {CLUB_TABS.map(({ id, label }) => {
              const selected = tab === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setTab(id)}
                  style={styles.tab}
                >
                  <Text style={[styles.tabText, selected && styles.selectedTabText]}>{label}</Text>
                  {selected ? <View style={styles.tabIndicator} /> : null}
                </Pressable>
              );
            })}
          </View>
          <Pressable accessibilityRole="button" onPress={showRules} style={styles.rulesButton}>
            <Info16Regular width={16} height={16} color={colors.textSecondary} />
            <Text style={styles.rulesText}>盼享卡说明</Text>
          </Pressable>
        </View>
      ) : null}
      <FlatList
        data={cards}
        keyExtractor={(card) => String(showingSale ? card.cardId : card.userCardId ?? card.cardId)}
        contentContainerStyle={[styles.list, cards.length === 0 && styles.emptyList]}
        refreshing={query.isRefetching && !mine.isFetchingNextPage}
        onRefresh={token || showingSale ? () => query.refetch() : undefined}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        renderItem={({ item: card }) => {
          const color = cardTextColor(card.textColor);
          const buyTime = card.buyTime?.replace("T", " ").slice(0, 19) || "-";
          const invalid = card.status === "INVALID";
          const intro = card.intro?.trim();
          const amount = diamond(showingSale ? card.price : card.balance);
          return (
            <View style={styles.item}>
              <View style={styles.face}>
                {card.bgUrl ? (
                  <CachedImage source={card.bgUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : null}
                <LinearGradient
                  colors={cardFaceGradient(color)}
                  locations={[0, 0.55, 1]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
                <Text numberOfLines={2} style={[styles.cardTitle, { color }]}>{card.cardName}</Text>
                <Text numberOfLines={2} style={[styles.discount, { color }]}>
                  {card.discountText || (card.discountRate != null ? `订单享 ${card.discountRate} 折` : "盼享卡")}
                </Text>
              </View>
              <View style={styles.cardBody}>
                {!clubId ? (
                  <View style={styles.cardDetails}>
                    {card.clubName ? <CardInfoRow label="俱乐部" value={card.clubName} /> : null}
                    {card.cardNo ? <CardInfoRow label="卡号" value={card.cardNo} /> : null}
                    <CardInfoRow label="购买时间" value={buyTime} />
                    {invalid ? (
                      <CardInfoRow label="状态" value={`已失效${card.invalidReason ? ` · ${card.invalidReason}` : ""}`} />
                    ) : null}
                  </View>
                ) : (
                  <>
                    {!showingSale && card.cardNo ? <Text style={styles.cardMeta}>卡号 {card.cardNo}</Text> : null}
                    {!showingSale ? <Text style={styles.cardMeta}>购买于 {buyTime}</Text> : null}
                  </>
                )}
                {intro ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`查看${card.cardName}完整介绍`}
                    onPress={() => setIntroCard(card)}
                    style={({ pressed }) => [styles.detailRow, styles.introRow, pressed && styles.pressedButton]}
                  >
                    <Text style={styles.detailLabel}>介绍</Text>
                    <View style={styles.introPreview}>
                      <Text numberOfLines={2} style={styles.detailValue}>{intro}</Text>
                      <ChevronRight16Regular width={14} height={14} color={colors.textSecondary} />
                    </View>
                  </Pressable>
                ) : null}
                <View style={[styles.cardFooter, !clubId && styles.myCardFooter]}>
                  <View style={[styles.amountRow, !clubId && styles.myCardBalance]}>
                    {!showingSale ? <Text style={!clubId ? styles.detailLabel : styles.balanceLabel}>余额</Text> : null}
                    <View style={styles.amountRow}>
                      <Text style={[styles.amount, showingSale && styles.saleAmount]}>{amount}</Text>
                      <Text style={styles.unit}>钻石</Text>
                    </View>
                  </View>
                  <View style={styles.actions}>
                    {showingSale ? (
                      <CardButton
                        primary
                        label="立即购买"
                        disabled={Boolean(token && !owned.isSuccess)}
                        onPress={() => openAction("purchase", card)}
                      />
                    ) : (
                      <>
                        <CardButton label="明细" onPress={() => openRecords(card)} />
                        {canRechargeCard(card) ? <CardButton label="续充" onPress={() => openAction("recharge", card)} /> : null}
                        {!invalid && (card.clubId || clubId) ? <CardButton primary label="去使用" onPress={() => openClub(card)} /> : null}
                      </>
                    )}
                  </View>
                </View>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          !token && !showingSale ? (
            <EmptyState message={clubId ? "登录后查看已购盼享卡" : "登录后查看卡券"} actionLabel="去登录" onAction={requireLogin} />
          ) : query.isError ? (
            <ErrorState onRetry={() => query.refetch()} />
          ) : query.isLoading ? (
            <LoadingState />
          ) : (
            <EmptyState message={showingSale ? "暂无可购买的盼享卡" : "还没有盼享卡"} />
          )
        }
        ListHeaderComponent={showingSale && owned.isError ? <ErrorState message="持卡状态加载失败" onRetry={() => owned.refetch()} /> : null}
        ListFooterComponent={!clubId && cards.length > 0 ? (
          <PaginationFooter
            loading={mine.isFetchingNextPage}
            hasMore={mine.hasNextPage}
            pageCount={mine.data?.pages.length}
            failed={mine.isFetchNextPageError}
            onRetry={loadMore}
          />
        ) : null}
      />
      {introCard ? (
        <BottomSheet
          visible={focused}
          onClose={closeIntro}
          contentStyle={[styles.introSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
        >
          <View style={styles.introHeader}>
            <Text accessibilityRole="header" numberOfLines={2} style={styles.introTitle}>
              {introCard.cardName}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="关闭介绍" onPress={closeIntro} style={styles.introClose}>
              <Dismiss20Regular width={20} height={20} color={colors.textSecondary} />
            </Pressable>
          </View>
          <ScrollView style={styles.introScroll} contentContainerStyle={styles.introBody} bounces={false}>
            <Text style={styles.introText}>{introCard.intro?.trim()}</Text>
          </ScrollView>
          <View style={styles.introFooter}>
            <Pressable
              accessibilityRole="button"
              onPress={closeIntro}
              style={({ pressed }) => [styles.button, styles.primaryButton, styles.introConfirm, pressed && styles.pressedButton]}
            >
              <Text style={[styles.buttonText, styles.primaryButtonText]}>知道了</Text>
            </Pressable>
          </View>
        </BottomSheet>
      ) : null}
      {action && action.token === token ? (
        <CardTransactionSheet
          key={`${token}:${action.kind}:${action.card.userCardId ?? action.card.cardId}`}
          token={action.token}
          visible={focused}
          card={action.card}
          kind={action.kind}
          onClose={() => setAction(null)}
        />
      ) : null}
    </CardPage>
  );
}

function CardInfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function CardButton({ label, primary = false, disabled = false, onPress }: {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary && styles.primaryButton,
        disabled && styles.disabledButton,
        pressed && styles.pressedButton,
      ]}
    >
      <Text style={[styles.buttonText, primary && styles.primaryButtonText, disabled && styles.disabledButtonText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    minHeight: 44,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabs: { flexDirection: "row", gap: 22 },
  tab: { minHeight: 44, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: 14, lineHeight: 22, color: colors.textSecondary },
  selectedTabText: { fontWeight: "600", color: colors.text },
  tabIndicator: { position: "absolute", bottom: 0, width: 22, height: 3, borderRadius: 2, backgroundColor: colors.brand },
  rulesButton: { minHeight: 44, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 4 },
  rulesText: { fontSize: 13, color: colors.textSecondary },
  list: { padding: 16, gap: 12 },
  emptyList: { flexGrow: 1 },
  item: { backgroundColor: colors.surface, borderRadius: 14, overflow: "hidden" },
  face: { minHeight: 144, padding: 16, paddingRight: 88, gap: 5, justifyContent: "center", backgroundColor: "#262B39", overflow: "hidden" },
  cardTitle: { fontSize: 22, lineHeight: 28, fontWeight: "700" },
  discount: { fontSize: 14, lineHeight: 20, fontWeight: "500" },
  cardBody: { padding: 14, gap: 8 },
  introRow: { minHeight: 36, paddingVertical: 8 },
  introPreview: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  introSheet: {
    maxHeight: "75%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  introHeader: { minHeight: 56, paddingHorizontal: 52, paddingVertical: 12, justifyContent: "center" },
  introTitle: { color: colors.text, fontSize: 17, lineHeight: 24, fontWeight: "700", textAlign: "center" },
  introClose: {
    position: "absolute",
    top: 6,
    right: 10,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  introScroll: { flexGrow: 0, flexShrink: 1 },
  introBody: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 },
  introText: { color: colors.text, fontSize: 14, lineHeight: 24 },
  introFooter: { paddingHorizontal: 20, paddingTop: 12 },
  introConfirm: { minHeight: 48, borderRadius: 12, alignItems: "center" },
  cardMeta: { color: colors.textTertiary, fontSize: 12, lineHeight: 18 },
  cardDetails: { gap: 6 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  detailLabel: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, flexShrink: 0 },
  detailValue: { flex: 1, textAlign: "right", color: colors.text, fontSize: 13, lineHeight: 20 },
  cardFooter: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  myCardFooter: {
    flexDirection: "column",
    flexWrap: "nowrap",
    alignItems: "stretch",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  amountRow: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  myCardBalance: { justifyContent: "space-between", alignItems: "center" },
  balanceLabel: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  amount: { ...getDDinProStyle(700), fontSize: 25, lineHeight: 30, color: colors.text },
  saleAmount: { color: colors.brand },
  unit: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginLeft: "auto" },
  button: { minHeight: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  primaryButton: { paddingHorizontal: 16, backgroundColor: colors.brand, borderColor: colors.brand },
  disabledButton: { backgroundColor: "#F1F2F4", borderColor: "#F1F2F4" },
  pressedButton: { opacity: 0.8 },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  primaryButtonText: { color: colors.surface },
  disabledButtonText: { color: colors.textSecondary },
});
