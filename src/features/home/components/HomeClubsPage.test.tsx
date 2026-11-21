import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomeClubsPage } from "./HomeClubsPage";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
}));

const FlashListHost = "FlashList" as unknown as ElementType;

vi.mock("react-native", () => ({
  RefreshControl: "RefreshControl",
  StyleSheet: { create: (styles: unknown) => styles },
  View: "View",
}));

vi.mock("@shopify/flash-list", async () => {
  const { createElement } = await import("react");
  return {
    FlashList: (props: Record<string, unknown>) =>
      createElement("FlashList", props),
  };
});

vi.mock("@/features/home/hooks/use-home-data", () => ({
  useHomeClubs: () => ({
    data: {
      pages: [
        {
          items: [
            {
              id: "1",
              name: "测试俱乐部",
              description: "俱乐部简介",
              onlineCount: 0,
              memberCount: 10,
              clubCode: "10001",
            },
          ],
        },
      ],
    },
    fetchNextPage: mocks.fetchNextPage,
    hasNextPage: true,
    isError: false,
    isFetchNextPageError: false,
    isFetching: false,
    isFetchingNextPage: false,
    isLoading: false,
    isRefetching: false,
    refetch: mocks.refetch,
  }),
}));

vi.mock("@/shared/hooks/use-is-offline", () => ({
  useIsOffline: () => false,
}));

vi.mock("@/features/home/components/ClubCard", () => ({
  ClubCard: () => null,
}));

vi.mock("@/shared/ui/AsyncStates", () => ({
  ListFallbackState: () => null,
  LoadingState: () => null,
}));

vi.mock("@/shared/ui/PaginationFooter", () => ({
  PaginationFooter: () => null,
}));

let renderer: ReactTestRenderer | undefined;

afterEach(() => {
  if (renderer) {
    act(() => renderer?.unmount());
  }
  renderer = undefined;
  vi.clearAllMocks();
});

describe("HomeClubsPage 分页", () => {
  it("惯性滚动中触底时立即预取下一页", () => {
    act(() => {
      renderer = create(
        <HomeClubsPage
          gameKey=""
          gameCategoryId=""
          topTab="home"
          focused
          bottomInset={0}
          headerHeight={0}
          sharedRefreshing={false}
          onRefreshShared={vi.fn()}
          onScrollActive={vi.fn()}
          onScrollSettled={vi.fn()}
        />,
      );
    });

    const list = renderer!.root.findByType(FlashListHost);
    act(() => {
      list.props.onScrollBeginDrag();
      list.props.onEndReached();
    });

    expect(mocks.fetchNextPage).toHaveBeenCalledTimes(1);
  });
});
