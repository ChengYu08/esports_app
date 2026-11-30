import { useAuthStore } from "@esports/auth";
import { Dismiss20Regular, Info16Regular } from "@fluentui/react-native-icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { requireLogin } from "@/shared/navigation/require-login";
import { colors } from "@/shared/theme/tokens";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/AsyncStates";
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

const CARD_FONTS = {
  [PANXIANG_TITLE_FONT]: require("../../../assets/fonts/AlimamaShuHeiTi-Bold.otf"),
};
const CARD_LIST_PADDING = 16;

export default function PanxiangCardScreen() {
  const { clubId } = useLocalSearchParams<{ clubId?: string }>();
  const focused = useIsFocused();
  const [titleFontLoaded] = useFonts(CARD_FONTS);
  const { width } = useWindowDimensions();
  const cardWidth = width - CARD_LIST_PADDING * 2;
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
      ) : null}
      <FlatList
        data={cards}
        keyExtractor={(card) => String(showingSale ? card.cardId : card.userCardId ?? card.cardId)}
        contentContainerStyle={[styles.list, cards.length === 0 && styles.emptyList]}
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
            showClub={!clubId}
            showUse={clubId ? card.status === "ACTIVE" : Boolean(card.clubId) && card.status !== "INVALID"}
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
  tabs: { flexDirection: "row", gap: 8 },
  tab: {
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedTab: { backgroundColor: "#E8EAF0" },
  tabText: { fontSize: 14, lineHeight: 22, color: colors.textSecondary },
  selectedTabText: { fontWeight: "600", color: colors.text },
  rulesButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  rulesText: { fontSize: 13, color: colors.brand, textDecorationLine: "underline" },
  list: { padding: CARD_LIST_PADDING, gap: 12 },
  emptyList: { flexGrow: 1 },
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
