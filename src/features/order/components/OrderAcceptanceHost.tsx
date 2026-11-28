import { useAuthStore } from "@esports/auth";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { OrderMultiCompanionSheet } from "./OrderMultiCompanionSheet";
import { useOrderAcceptance, type OrderAcceptanceSelection } from "../order-acceptance";

export function OrderAcceptanceHost() {
  const selection = useOrderAcceptance((state) => state.selection);
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const current = selection?.token === token && selection?.userId === userId;
  useEffect(() => {
    if (selection && !current) {
      selection.finish(false);
    }
  }, [selection, current]);
  return selection && current ? <OrderAcceptanceSheet key={selection.id} selection={selection} /> : null;
}

function OrderAcceptanceSheet({ selection }: { selection: OrderAcceptanceSelection }) {
  const [submitting, setSubmitting] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const remoteSearch = Boolean(selection.searchCandidates);
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(keyword.trim()), 300);
    return () => clearTimeout(timer);
  }, [keyword]);
  const candidates = useQuery({
    queryKey: ["order-acceptance-candidates", selection.id],
    queryFn: () => selection.loadCandidates?.() ?? Promise.resolve([]),
    enabled: !remoteSearch,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const search = useInfiniteQuery({
    queryKey: ["order-acceptance-search", selection.id, searchTerm],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => selection.searchCandidates!(searchTerm, pageParam, signal),
    getNextPageParam: (last) => last.hasMore ? last.nextPage : undefined,
    enabled: remoteSearch && Boolean(searchTerm),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const waitingSearch = keyword.trim() !== searchTerm;
  const available = remoteSearch
    ? searchTerm && !waitingSearch ? search.data?.pages.flatMap((page) => page.items) ?? [] : []
    : candidates.data ?? [];
  // 同一用户可能有多个俱乐部档案，选人按用户去重并排除主陪本人。
  const unique = [...new Map(available
    .filter((candidate) => Number.isSafeInteger(candidate.userId) && candidate.userId > 0 && String(candidate.userId) !== selection.userId)
    .map((candidate) => [candidate.userId, candidate])).values()];
  const loadError = remoteSearch
    ? search.isError ? search.error.message : undefined
    : candidates.isError ? candidates.error.message : undefined;
  const retry = () => {
    const request = remoteSearch
      ? search.isFetchNextPageError ? search.fetchNextPage() : search.refetch()
      : candidates.refetch();
    request.catch(() => {});
  };
  const loadMore = () => {
    if (search.hasNextPage && !search.isFetching && !search.isFetchNextPageError && !waitingSearch) {
      search.fetchNextPage().catch(() => {});
    }
  };

  return (
    <OrderMultiCompanionSheet
      visible
      needSelect={selection.needSelect}
      candidates={unique}
      loading={remoteSearch ? waitingSearch || search.isFetching && !search.isFetchingNextPage : candidates.isFetching}
      loadError={loadError}
      onRetry={retry}
      emptyMessage={remoteSearch && !keyword.trim() ? "输入昵称或 ID，搜索本俱乐部的陪玩" : undefined}
      onSearchChange={remoteSearch ? setKeyword : undefined}
      onLoadMore={remoteSearch ? loadMore : undefined}
      loadingMore={search.isFetchingNextPage}
      submitting={submitting}
      confirmLabel="确认并接单"
      onClose={() => selection.finish(false)}
      onConfirm={async (userIds) => {
        setSubmitting(true);
        try {
          await selection.accept(userIds);
          selection.finish(true);
        } catch (error) {
          setSubmitting(false);
          throw error;
        }
      }}
    />
  );
}
