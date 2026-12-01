import { useAuthStore } from "@esports/auth";
import { Dismiss20Regular, Info16Regular } from "@fluentui/react-native-icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { CouponsListPanel } from "@/features/coupon/components/CouponsListPanel";
import { requireLogin } from "@/shared/navigation/require-login";
import { colors } from "@/shared/theme/tokens";
import { EmptyState, ErrorState, ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { CardPage } from "./CardPage";
import { CardTransactionSheet } from "./CardTransactionSheet";
import { PANXIANG_TITLE_FONT, PanxiangCardFace } from "./PanxiangCardFace";
import { CARD_QUERY_KEY, nextCardPage, panxiangCardApi, type PanxiangCard } from "./panxiang-card.api";

type CardAction = { kind: "purchase" | "recharge"; card: PanxiangCard; token: string };

const CLUB_TABS = [
  { id: "sale", label: "未购买" },
  { id: "owned", label: "已购买" },
] as const;

const MINE_L1_TABS = [
  { id: "coupon", label: "优惠券" },
  { id: "panxiang", label: "盼享卡" },
] as const;

type MineL1TabId = (typeof MINE_L1_TABS)[number]["id"];

const CARD_FONTS = {
  [PANXIANG_TITLE_FONT]: require("../../../assets/fonts/AlimamaShuHeiTi-Bold.otf"),
};
const CARD_LIST_PADDING = 16;

function resolveMineL1Tab(tab?: string): MineL1TabId {
  return tab === "panxiang" ? "panxiang" : "coupon";
}

export default function PanxiangCardScreen() {
  const { clubId, tab: tabParam } = useLocalSearchParams<{
    clubId?: string | string[];
    tab?: string | string[];
  }>();
  const focused = useIsFocused();
  const [titleFontLoaded] = useFonts(CARD_FONTS);
  const { width } = useWindowDimensions();
  const cardWidth = width - CARD_LIST_PADDING * 2;
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  const [clubTab, setClubTab] = useState<(typeof CLUB_TABS)[number]["id"]>("sale");
  const [action, setAction] = useState<CardAction | null>(null);
  const [introCard, setIntroCard] = useState<PanxiangCard | null>(null);
  const tabValue = Array.isArray(tabParam) ? tabParam[0] : tabParam;
  const clubIdValue = Array.isArray(clubId) ? clubId[0] : clubId;
  const mineL1Tab = resolveMineL1Tab(tabValue);
  const showingMineCards = !clubIdValue && mineL1Tab === "panxiang";
  const showingMineCoupons = !clubIdValue && mineL1Tab === "coupon";

  const onSale = useQuery({
    queryKey: [...CARD_QUERY_KEY, "sale", token, clubIdValue],
    enabled: Boolean(clubIdValue),
    queryFn: ({ signal }) => panxiangCardApi.onSale(clubIdValue!, token ?? undefined, signal),
  });
  const owned = useQuery({
    queryKey: [...CARD_QUERY_KEY, "owned", token, clubIdValue],
    enabled: Boolean(token && clubIdValue),
    queryFn: ({ signal }) => panxiangCardApi.owned(clubIdValue!, token!, signal),
  });
  const mine = useInfiniteQuery({
    queryKey: [...CARD_QUERY_KEY, "mine", token],
    enabled: Boolean(token && showingMineCards),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => panxiangCardApi.myPage(pageParam, token!, signal),
    getNextPageParam: nextCardPage,
  });

  const showingSale = Boolean(clubIdValue && clubTab === "sale");
  const query = clubIdValue ? (showingSale ? onSale : owned) : mine;
  const activeCards = (owned.data ?? []).filter((card) => card.status === "ACTIVE");
  const activeIds = new Set(activeCards.map((card) => String(card.cardId)));
  const saleCards = (onSale.data ?? []).filter((card) => !activeIds.has(String(card.cardId)));
  const cards = clubIdValue
    ? showingSale ? saleCards : activeCards
    : mine.data?.pages.flatMap((page) => page.records) ?? [];
  const title = clubIdValue ? "盼享卡" : "我的卡券";
  const showCardList = Boolean(clubIdValue) || showingMineCards;

  function loadMore() {
    if (showingMineCards && mine.hasNextPage && !mine.isFetching) {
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
    const id = card.clubId ?? clubIdValue;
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

  function setMineL1Tab(id: MineL1TabId) {
    router.setParams({ tab: id });
  }

  return (
    <CardPage
      title={title}
      backgroundColor={clubIdValue ? undefined : "#F2F2F2"}
      headerBackgroundColor={clubIdValue ? undefined : "#F2F2F2"}
    >
      {clubIdValue ? (
        <View style={styles.toolbar}>
          <View accessibilityRole="tablist" style={styles.tabs}>
            {CLUB_TABS.map(({ id, label }) => {
              const selected = clubTab === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setClubTab(id)}
                  style={[styles.tab, selected && styles.selectedTab]}
                >
                  <Text style={[styles.tabText, selected && styles.selectedTabText]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable accessibilityRole="button" onPress={showRules} style={styles.rulesButton}>
            <Info16Regular width={16} height={16} color={colors.brand} />
            <Text style={styles.rulesText}>盼享卡说明</Text>
          </Pressable>
        </View>
      ) : (
        <View accessibilityRole="tablist" style={styles.mineL1Tabs}>
          {MINE_L1_TABS.map(({ id, label }) => {
            const selected = mineL1Tab === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                hitSlop={4}
                onPress={() => setMineL1Tab(id)}
                style={styles.mineL1Tab}
              >
                {/* Semibold 占位，避免 Regular/Semibold 切换导致宽度与基线跳动 */}
                <Text style={[styles.mineL1TabTextMeasure]}>{label}</Text>
                <Text
                  style={[
                    styles.mineL1TabTextPaint,
                    selected ? styles.mineL1TabTextSelected : styles.mineL1TabTextIdle,
                  ]}
                >
                  {label}
                </Text>
                {selected ? <View style={styles.mineL1Indicator} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {showingMineCoupons ? (
        <CouponsListPanel active={focused} includeSafeBottom={false} />
      ) : null}
      {showCardList ? (
        <FlatList
          data={cards}
          keyExtractor={(card) => String(showingSale ? card.cardId : card.userCardId ?? card.cardId)}
          contentContainerStyle={[
            styles.list,
            cards.length === 0 && styles.emptyList,
          ]}
          style={!clubIdValue ? styles.mineList : undefined}
          refreshing={query.isRefetching && !mine.isFetchingNextPage}
          onRefresh={token || showingSale ? () => query.refetch() : undefined}
          onEndReached={loadMore}
          onEndReachedThreshold={0.35}
          renderItem={({ item: card }) => (
            <PanxiangCardFace
              card={card}
              availableWidth={cardWidth}
              variant={showingSale ? "sale" : "owned"}
              titleFontLoaded={titleFontLoaded}
              showClub={!clubIdValue}
              showUse={clubIdValue ? card.status === "ACTIVE" : Boolean(card.clubId) && card.status !== "INVALID"}
              purchaseDisabled={Boolean(token && !owned.isSuccess)}
              onIntro={() => setIntroCard(card)}
              onPurchase={() => openAction("purchase", card)}
              onRecords={() => openRecords(card)}
              onRecharge={() => openAction("recharge", card)}
              onUse={() => openClub(card)}
            />
          )}
          ListEmptyComponent={
            !token && !showingSale ? (
              <EmptyState
                message={clubIdValue ? "登录后查看已购盼享卡" : "登录后查看卡券"}
                actionLabel="去登录"
                onAction={requireLogin}
                style={styles.listEmpty}
              />
            ) : query.isError ? (
              <ErrorState onRetry={() => query.refetch()} />
            ) : query.isLoading ? (
              <LoadingState />
            ) : clubIdValue ? (
              <EmptyState
                message={showingSale ? "暂无可购买的盼享卡" : "还没有盼享卡"}
                style={styles.listEmpty}
              />
            ) : (
              // 我的卡券-盼享卡空态：对齐 Figma「这里空无一物～」，列表剩余区居中
              <ListFallbackState kind="empty" />
            )
          }
          ListHeaderComponent={showingSale && owned.isError ? <ErrorState message="持卡状态加载失败" onRetry={() => owned.refetch()} /> : null}
          ListFooterComponent={showingMineCards && cards.length > 0 ? (
            <PaginationFooter
              loading={mine.isFetchingNextPage}
              hasMore={mine.hasNextPage}
              pageCount={mine.data?.pages.length}
              failed={mine.isFetchNextPageError}
              onRetry={loadMore}
            />
          ) : null}
        />
      ) : null}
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
              style={({ pressed }) => [styles.introConfirm, pressed && styles.pressedButton]}
            >
              <Text style={styles.introConfirmText}>知道了</Text>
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

const styles = StyleSheet.create({
  toolbar: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingTop: 4,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
  },
  tabs: { flexDirection: "row", gap: 12 },
  tab: {
    minHeight: 26,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 0.5,
    borderColor: "transparent",
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedTab: { backgroundColor: "#FFF5F7", borderColor: "#FF99AD" },
  tabText: { fontSize: 12, lineHeight: 18, color: "#656566", includeFontPadding: false },
  selectedTabText: { fontWeight: "500", color: "#FE1F4C" },
  rulesButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  rulesText: { fontSize: 13, color: colors.brand, textDecorationLine: "underline" },
  // Figma L1 Tabs/normal：灰底、py8、px16、option 间距 24
  mineL1Tabs: {
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#F2F2F2",
  },
  mineL1Tab: {
    position: "relative",
    height: 32,
    justifyContent: "center",
    alignItems: "center",
  },
  mineL1TabTextMeasure: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    opacity: 0,
    includeFontPadding: false,
  },
  mineL1TabTextPaint: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 4,
    height: 24,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  mineL1TabTextIdle: {
    color: "#656566",
    fontWeight: "400",
  },
  mineL1TabTextSelected: {
    color: "#0D0D0F",
    fontWeight: "600",
  },
  mineL1Indicator: {
    position: "absolute",
    bottom: 0,
    alignSelf: "center",
    width: 12,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#FE1F4C",
  },
  list: { padding: CARD_LIST_PADDING, gap: 12 },
  // flex 只加在 FlatList 外层；勿写入 contentContainerStyle，否则有数据时无法滚动
  mineList: { flex: 1, backgroundColor: "#F2F2F2" },
  emptyList: { flexGrow: 1 },
  listEmpty: { flexGrow: 1 },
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
  introConfirm: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  introConfirmText: { color: colors.surface, fontSize: 13, fontWeight: "600" },
  pressedButton: { opacity: 0.8 },
});
