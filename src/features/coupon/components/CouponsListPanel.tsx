import { useAuthStore } from "@esports/auth";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  FlatList,
  StyleSheet,
  View,
  type ListRenderItem,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { openActivityCouponUse } from "@/features/activity/open-activity-coupon-use";
import {
  COUPON_PAGE_SIZE,
  couponTabToStatus,
  couponsNextPage,
  pageMyActivityCoupons,
} from "@/features/coupon/api/coupon.api";
import type {
  CouponListTab,
  MyActivityCoupon,
} from "@/features/coupon/api/coupon.types";
import { CouponCard } from "@/features/coupon/components/CouponCard";
import { CouponStatusTabs } from "@/features/coupon/components/CouponStatusTabs";
import { usePullToRefresh } from "@/shared/hooks/use-pull-to-refresh";
import { spacing } from "@/shared/theme/tokens";
import {
  EmptyState,
  ErrorState,
  ListFallbackState,
  LoadingState,
} from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";

const keyExtractor = (item: MyActivityCoupon) => String(item.userCouponId);

type CouponsListPanelProps = {
  /** 外层 Tab 是否选中；未选中时不拉数、不展示刷新态 */
  active?: boolean;
  /** 为 false 时不额外叠底部安全区（外层 CardPage 已处理） */
  includeSafeBottom?: boolean;
};

export function CouponsListPanel({
  active = true,
  includeSafeBottom = true,
}: CouponsListPanelProps) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.accessToken);
  const [tab, setTab] = useState<CouponListTab>("ALL");
  const enabled = Boolean(accessToken) && focused && active;
  const status = couponTabToStatus(tab);

  const listQuery = useInfiniteQuery({
    queryKey: ["activity", "coupon", "my", accessToken, tab],
    initialPageParam: 1,
    queryFn: ({ signal, pageParam }) =>
      pageMyActivityCoupons(
        accessToken!,
        pageParam,
        COUPON_PAGE_SIZE,
        status,
        signal,
      ),
    getNextPageParam: (last, _pages, page) =>
      couponsNextPage(last, page, COUPON_PAGE_SIZE),
    enabled,
    staleTime: 30_000,
  });

  const items = useMemo(
    () => listQuery.data?.pages.flatMap((page) => page.records ?? []) ?? [],
    [listQuery.data],
  );

  const pullToRefresh = usePullToRefresh(async () => {
    await listQuery.refetch();
  });

  const onEndReached = useCallback(() => {
    if (
      !listQuery.hasNextPage ||
      listQuery.isFetchingNextPage ||
      listQuery.isError
    ) {
      return;
    }
    void listQuery.fetchNextPage();
  }, [
    listQuery.fetchNextPage,
    listQuery.hasNextPage,
    listQuery.isError,
    listQuery.isFetchingNextPage,
  ]);

  const handleUseCoupon = useCallback(
    (coupon: MyActivityCoupon) => {
      void openActivityCouponUse(coupon.userCouponId, queryClient);
    },
    [queryClient],
  );

  const renderItem = useCallback<ListRenderItem<MyActivityCoupon>>(
    ({ item }) => <CouponCard coupon={item} onUse={handleUseCoupon} />,
    [handleUseCoupon],
  );

  const listEmpty = useMemo(() => {
    if (listQuery.isPending) {
      return <LoadingState message="加载中…" style={styles.emptyWrap} />;
    }
    if (listQuery.isError) {
      return null;
    }
    // 对齐 Figma 我的卡券空页：熊猫插画 +「这里空无一物～」，在列表剩余区居中
    return <ListFallbackState kind="empty" />;
  }, [listQuery.isError, listQuery.isPending]);

  const listFooter = useMemo(() => {
    if (listQuery.isError && items.length === 0) {
      return (
        <ErrorState
          message={
            listQuery.error instanceof Error
              ? listQuery.error.message
              : "优惠券列表加载失败"
          }
          onRetry={() => listQuery.refetch()}
        />
      );
    }
    if (listQuery.isError) {
      return (
        <ErrorState
          message={
            listQuery.error instanceof Error
              ? listQuery.error.message
              : "优惠券列表加载失败"
          }
          onRetry={() => {
            if (listQuery.isFetchNextPageError) {
              void listQuery.fetchNextPage();
            } else {
              void listQuery.refetch();
            }
          }}
        />
      );
    }
    if (items.length === 0) {
      return null;
    }
    return (
      <PaginationFooter
        loading={listQuery.isFetchingNextPage}
        hasMore={Boolean(listQuery.hasNextPage)}
        pageCount={listQuery.data?.pages.length}
        showEndOnFirstPage
        failed={listQuery.isFetchNextPageError}
        onRetry={listQuery.fetchNextPage}
        style={styles.loadMoreFooter}
      />
    );
  }, [
    items.length,
    listQuery.data?.pages.length,
    listQuery.error,
    listQuery.fetchNextPage,
    listQuery.hasNextPage,
    listQuery.isError,
    listQuery.isFetchNextPageError,
    listQuery.isFetchingNextPage,
    listQuery.refetch,
  ]);

  const contentContainerStyle = useMemo(
    () => [
      styles.listContent,
      {
        paddingBottom: includeSafeBottom
          ? Math.max(insets.bottom, spacing.lg)
          : spacing.lg,
      },
      items.length === 0 ? styles.listContentEmpty : null,
    ],
    [includeSafeBottom, items.length, insets.bottom],
  );

  return (
    <View style={styles.panel}>
      <CouponStatusTabs value={tab} onChange={setTab} />

      {!enabled ? (
        <EmptyState message="请先登录后查看优惠券" style={styles.emptyWrap} />
      ) : (
        <FlatList
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          automaticallyAdjustsScrollIndicatorInsets={false}
          style={styles.list}
          data={items}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ItemSeparatorComponent={ItemSeparator}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          contentContainerStyle={contentContainerStyle}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.35}
          refreshing={focused && active && pullToRefresh.refreshing}
          onRefresh={pullToRefresh.onRefresh}
        />
      )}
    </View>
  );
}

function ItemSeparator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    backgroundColor: "#F2F2F2",
  },
  list: {
    flex: 1,
    backgroundColor: "#F2F2F2",
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  separator: {
    height: 16,
  },
  loadMoreFooter: {
    paddingVertical: 12,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: "center",
  },
});
