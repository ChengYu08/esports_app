import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CircleScreen } from "./CircleScreen";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const blockedUsers = vi.hoisted(() => new Set<string>());
const loadedTabs = vi.hoisted(() => ({ hot: true, follow: false }));
const invalidatedTabs = vi.hoisted(() => ({ hot: false, follow: false }));
const finishLoading = vi.hoisted(() => ({ hot: null as (() => void) | null, follow: null as (() => void) | null }));
const pagination = vi.hoisted(() => ({
  loading: false,
  failed: false,
  hasMore: false,
  pageCount: 1,
  postCount: 1,
  fetchNextPage: vi.fn(),
}));
const scrollToOffset = vi.hoisted(() => vi.fn());
const voiceRoomState = vi.hoisted(() => ({
  activeRoom: null as { roomId: string } | null,
  joiningRoom: null as { roomId: string } | null,
}));
const ViewHost = "View" as unknown as ElementType;
const FlashListHost = "FlashList" as unknown as ElementType;
const PressableHost = "Pressable" as unknown as ElementType;

afterEach(() => {
  voiceRoomState.activeRoom = null;
  voiceRoomState.joiningRoom = null;
});

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  ActivityIndicator: "ActivityIndicator",
  Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
  Text: "Text",
  View: "View",
}));
vi.mock("@shopify/flash-list", async () => {
  const { createElement, forwardRef, useImperativeHandle } = await import("react");
  return { FlashList: forwardRef((props, ref) => {
    useImperativeHandle(ref, () => ({ scrollToOffset }));
    return createElement("FlashList", props);
  }) };
});
vi.mock("@tanstack/react-query", () => ({
  infiniteQueryOptions: (options: unknown) => options,
  useQueryClient: () => ({
    getQueryData: (queryKey: string[]) => {
      const kind = queryKey[1] as "latest" | "hot" | "follow";
      return kind === "latest" || loadedTabs[kind] ? { pages: [] } : undefined;
    },
    getQueryState: (queryKey: string[]) => ({
      isInvalidated: invalidatedTabs[queryKey[1] as "hot" | "follow"] ?? false,
    }),
    fetchInfiniteQuery: ({ queryKey }: { queryKey: string[] }) => {
      const kind = queryKey[1] as "hot" | "follow";
      return new Promise((resolve) => {
        finishLoading[kind] = () => {
          loadedTabs[kind] = true;
          resolve({ pages: [{ list: [{ id: `${kind}-video`, authorId: "author" }] }] });
        };
      });
    },
  }),
  useInfiniteQuery: ({ queryKey, placeholderData }: { queryKey: string[]; placeholderData?: unknown }) => {
    const kind = queryKey[1] as "latest" | "hot" | "follow";
    const loaded = kind === "latest" || loadedTabs[kind];
    const shownKind = loaded ? kind : placeholderData ? "latest" : null;
    return {
      data: shownKind
        ? {
            pages: Array.from({ length: pagination.pageCount }, (_, index) => ({
              list: index === 0
                ? Array.from({ length: pagination.postCount }, (_, postIndex) => ({
                    id: postIndex === 0 ? `${shownKind}-video` : `${shownKind}-video-${postIndex}`,
                    authorId: "author",
                  }))
                : [],
            })),
          }
        : undefined,
      isPlaceholderData: !loaded && Boolean(placeholderData),
      isLoading: !loaded && !placeholderData,
      isError: false,
      isSuccess: loaded || Boolean(placeholderData),
      isRefetching: false,
      isFetchingNextPage: pagination.loading,
      isFetchNextPageError: pagination.failed,
      fetchNextPage: pagination.fetchNextPage,
      hasNextPage: pagination.hasMore,
    };
  },
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { accessToken: string; isCompanion: boolean }) => unknown) =>
    selector({ accessToken: "token", isCompanion: false }),
}));
vi.mock("@fluentui/react-native-icons", () => ({
  Camera24Regular: () => null,
  Search24Regular: () => null,
}));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock("react-native-gesture-handler", () => {
  const gesture = {
    enabled() { return this; },
    maxPointers() { return this; },
    activeOffsetX() { return this; },
    failOffsetY() { return this; },
    runOnJS() { return this; },
    onEnd() { return this; },
  };
  return { Gesture: { Pan: () => gesture }, GestureDetector: "GestureDetector" };
});
vi.mock("@/features/circle/circle-player-pool", () => ({
  CIRCLE_HOME_FEED_ID: "circle-home",
  circlePlayerPool: { activateFeed: vi.fn(), conditionalRelease: vi.fn() },
}));
vi.mock("@/features/circle/use-circle-blocked-users", () => ({
  useCircleBlockedUserIds: () => blockedUsers,
}));
vi.mock("@/features/voice-room/voice-room-session", () => ({
  useVoiceRoomSessionStore: (selector: (state: typeof voiceRoomState) => unknown) =>
    selector(voiceRoomState),
}));
vi.mock("@/features/circle/components/CircleVideoCard", () => ({ CircleVideoCard: () => null }));
vi.mock("@/features/circle/components/CircleFeedSkeleton", () => ({ CircleFeedSkeleton: () => null }));
vi.mock("@/shared/ui/AsyncStates", () => ({ EmptyState: () => null }));
vi.mock("@/shared/navigation/require-login", () => ({ requireLogin: () => true }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/features/circle/circle.api", () => ({ fetchCircleFeedPage: vi.fn() }));
vi.mock("@/shared/theme/typography", () => ({ SYSTEM_FONT: "System" }));

describe("CircleScreen tab transition", () => {
  it("语聊房后台运行时当前视频与语聊混音播放", async () => {
    voiceRoomState.activeRoom = { roomId: "voice-room" };
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(<CircleScreen active bottomInset={0} />);
    });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({
        nativeEvent: { layout: { height: 800 } },
      });
    });

    const list = renderer!.root.findByType(FlashListHost);
    const currentCard = list.props.renderItem({
      item: list.props.data[0],
      index: 0,
    }).props;
    expect(currentCard.active).toBe(true);
    expect(currentCard.mixWithVoiceRoom).toBe(true);

    await act(async () => renderer?.unmount());
  });

  it("切到盼友圈自动播放首条视频，手动暂停后重新进入也自动播放", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(<CircleScreen active={false} bottomInset={0} />);
    });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({ nativeEvent: { layout: { height: 800 } } });
    });
    const firstCard = () => {
      const list = renderer!.root.findByType(FlashListHost);
      return list.props.renderItem({ item: list.props.data[0], index: 0 }).props;
    };
    expect(firstCard().active).toBe(false);
    expect(firstCard().isCurrent).toBe(true);
    await act(async () => {
      renderer?.update(<CircleScreen active bottomInset={0} />);
    });
    expect(firstCard().active).toBe(true);
    expect(firstCard().isCurrent).toBe(true);
    expect(firstCard().playing).toBe(true);

    await act(async () => { firstCard().onPlaybackChange("hot-video", false); });
    expect(firstCard().playing).toBe(false);
    await act(async () => { renderer?.update(<CircleScreen active={false} bottomInset={0} />); });
    expect(firstCard().active).toBe(false);
    expect(firstCard().isCurrent).toBe(true);
    await act(async () => { renderer?.update(<CircleScreen active bottomInset={0} />); });
    expect(firstCard().playing).toBe(true);
    await act(async () => renderer?.unmount());
  });

  it("惯性滚动结束在两条视频中间时校正回整页", async () => {
    scrollToOffset.mockClear();
    let renderer: ReactTestRenderer | undefined;
    await act(async () => { renderer = create(<CircleScreen active bottomInset={0} />); });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({ nativeEvent: { layout: { height: 800 } } });
    });
    await act(async () => {
      renderer?.root.findByType(FlashListHost).props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { y: 350 } } });
    });
    expect(scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
    await act(async () => renderer?.unmount());
  });

  it("切换最新、最热、关注时只展示当前 Tab 的视频", async () => {
    loadedTabs.hot = true;
    loadedTabs.follow = false;
    finishLoading.hot = null;
    finishLoading.follow = null;
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(<CircleScreen active bottomInset={0} />);
    });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({
        nativeEvent: { layout: { height: 800 } },
      });
    });

    expect(renderer?.root.findByType(FlashListHost).props.data).toEqual([
      { id: "hot-video", authorId: "author" },
    ]);
    const hotList = renderer?.root.findByType(FlashListHost);

    const tabs = () => renderer?.root.findAllByType(PressableHost)
      .filter((item) => item.props.accessibilityRole === "tab");
    await act(async () => {
      tabs()?.[0].props.onPress();
    });
    expect(renderer?.root.findByType(FlashListHost).props.data).toEqual([
      { id: "latest-video", authorId: "author" },
    ]);
    expect(tabs()?.[0].props.accessibilityState.selected).toBe(true);

    await act(async () => tabs()?.[1].props.onPress());
    expect(renderer?.root.findByType(FlashListHost).props.data).toEqual([
      { id: "hot-video", authorId: "author" },
    ]);
    expect(renderer?.root.findByType(FlashListHost)).not.toBe(hotList);
    expect(tabs()?.[1].props.accessibilityState.selected).toBe(true);

    await act(async () => tabs()?.[2].props.onPress());
    expect(renderer?.root.findByType(FlashListHost).props.data).toEqual([
      { id: "hot-video", authorId: "author" },
    ]);
    await act(async () => finishLoading.follow?.());
    expect(renderer?.root.findByType(FlashListHost).props.data).toEqual([
      { id: "follow-video", authorId: "author" },
    ]);

    await act(async () => tabs()?.[0].props.onPress());
    expect(renderer?.root.findByType(FlashListHost).props.data).toEqual([
      { id: "latest-video", authorId: "author" },
    ]);

    await act(async () => renderer?.unmount());
  });

  it("关注列表缓存失效时等待新数据再切换", async () => {
    loadedTabs.follow = true;
    invalidatedTabs.follow = true;
    let renderer: ReactTestRenderer | undefined;
    await act(async () => { renderer = create(<CircleScreen active bottomInset={0} />); });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({ nativeEvent: { layout: { height: 800 } } });
    });
    const tabs = () => renderer!.root.findAllByType(PressableHost)
      .filter((item) => item.props.accessibilityRole === "tab");
    await act(async () => { tabs()[2].props.onPress(); });
    expect(tabs()[1].props.accessibilityState.selected).toBe(true);
    await act(async () => { finishLoading.follow?.(); });
    expect(tabs()[2].props.accessibilityState.selected).toBe(true);
    invalidatedTabs.follow = false;
    await act(async () => renderer?.unmount());
  });
});

describe("CircleScreen pagination feedback", () => {
  it("静默加载下一页，并展示失败重试和刷到底提示", async () => {
    pagination.loading = true;
    pagination.failed = false;
    pagination.hasMore = true;
    pagination.pageCount = 1;
    pagination.fetchNextPage.mockClear();

    let renderer: ReactTestRenderer | undefined;
    await act(async () => { renderer = create(<CircleScreen active bottomInset={20} />); });
    expect(renderer?.root.findAllByProps({ accessibilityLabel: "正在加载更多内容" })).toHaveLength(0);

    pagination.loading = false;
    pagination.failed = true;
    await act(async () => { renderer?.update(<CircleScreen active bottomInset={20} />); });
    const retry = renderer?.root.findAllByType(PressableHost)
      .find((item) => item.props.accessibilityRole === "button");
    expect(retry).toBeDefined();
    await act(async () => { retry?.props.onPress(); });
    expect(pagination.fetchNextPage).toHaveBeenCalledTimes(1);

    pagination.failed = false;
    pagination.hasMore = false;
    pagination.pageCount = 2;
    await act(async () => { renderer?.update(<CircleScreen active bottomInset={20} />); });
    expect(renderer?.root.findAllByProps({ children: "暂时刷到底了" })).toHaveLength(1);
    await act(async () => renderer?.unmount());

    pagination.loading = false;
    pagination.failed = false;
    pagination.hasMore = false;
    pagination.pageCount = 1;
  });

  it("距离列表末尾三条视频时提前加载下一页", async () => {
    pagination.loading = false;
    pagination.failed = false;
    pagination.hasMore = true;
    pagination.pageCount = 1;
    pagination.fetchNextPage.mockClear();

    let renderer: ReactTestRenderer | undefined;
    await act(async () => { renderer = create(<CircleScreen active bottomInset={0} />); });

    expect(pagination.fetchNextPage).toHaveBeenCalledTimes(1);
    await act(async () => renderer?.unmount());

    pagination.hasMore = false;
  });

  it("仅在最后一条视频显示刷到底提示，回滑后隐藏", async () => {
    pagination.hasMore = false;
    pagination.pageCount = 1;
    pagination.postCount = 3;
    let renderer: ReactTestRenderer | undefined;
    try {
      await act(async () => { renderer = create(<CircleScreen active bottomInset={0} />); });
      await act(async () => {
        renderer?.root.findAllByType(ViewHost)[0].props.onLayout({ nativeEvent: { layout: { height: 800 } } });
      });
      const notice = () => renderer!.root.findAllByProps({ children: "暂时刷到底了" });
      expect(notice()).toHaveLength(0);
      await act(async () => {
        renderer?.root.findByType(FlashListHost).props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { y: 1600 } } });
      });
      expect(notice()).toHaveLength(1);
      await act(async () => {
        renderer?.root.findByType(FlashListHost).props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { y: 800 } } });
      });
      expect(notice()).toHaveLength(0);
    } finally {
      await act(async () => renderer?.unmount());
      pagination.postCount = 1;
    }
  });
});
