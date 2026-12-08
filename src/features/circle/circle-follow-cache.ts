import {
  CIRCLE_FEED_QUERY_PREFIX,
  CIRCLE_PROFILE_QUERY_PREFIX,
  CIRCLE_SEARCH_RESULTS_QUERY_PREFIX,
  CIRCLE_USER_VIDEOS_QUERY_PREFIX,
} from "@/features/circle/circle-query-keys";

type CircleCacheItem = {
  id: string;
  followed?: boolean;
  [key: string]: unknown;
};

type CircleCacheData = {
  pages: {
    list: CircleCacheItem[];
    [key: string]: unknown;
  }[];
  [key: string]: unknown;
};

type CircleQueryClient = {
  setQueriesData: (
    filters: { queryKey: readonly string[] },
    updater: (data: CircleCacheData | undefined) => CircleCacheData | undefined,
  ) => unknown;
};

const CIRCLE_FOLLOW_QUERY_PREFIXES = [
  CIRCLE_FEED_QUERY_PREFIX,
  CIRCLE_SEARCH_RESULTS_QUERY_PREFIX,
  CIRCLE_PROFILE_QUERY_PREFIX,
  CIRCLE_USER_VIDEOS_QUERY_PREFIX,
] as const;

export function syncCircleFollowCaches({
  queryClient,
  postId,
  followed,
}: {
  queryClient: CircleQueryClient;
  postId: string;
  followed: boolean;
}): void {
  for (const queryKey of CIRCLE_FOLLOW_QUERY_PREFIXES) {
    queryClient.setQueriesData({ queryKey }, (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          list: page.list.map((item) =>
            item.id === postId ? { ...item, followed } : item,
          ),
        })),
      },
    );
  }
}
