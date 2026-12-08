import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import CircleSearchResultsScreen from "./CircleSearchResultsScreen";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const blockedUsers = vi.hoisted(() => new Set<string>());
const searchParams = vi.hoisted(() => ({ topic: "测试话题", videoId: undefined as string | undefined }));
const frameCallbacks = vi.hoisted(() => [] as ((timestamp: number) => void)[]);
const ViewHost = "View" as unknown as ElementType;
const FlashListHost = "FlashList" as unknown as ElementType;

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
  Text: "Text",
  View: "View",
}));
vi.mock("@shopify/flash-list", async () => {
  const { createElement, forwardRef, useImperativeHandle } = await import("react");
  return {
    FlashList: forwardRef((props, ref) => {
      useImperativeHandle(ref, () => ({
        scrollToIndex: vi.fn(),
        scrollToOffset: vi.fn(),
      }));
      return createElement("FlashList", props);
    }),
  };
});
vi.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: () => ({
    data: {
      pages: [{ list: [
        { id: "first-video", authorId: "author", videoUrl: "first.mp4" },
        { id: "target-video", authorId: "author", videoUrl: "target.mp4" },
      ] }],
    },
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isError: false,
    isFetchingNextPage: false,
    isLoading: false,
    isRefetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: "token" }),
}));
vi.mock("@fluentui/react-native-icons", () => ({ ChevronLeft24Regular: () => null }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    router: { back: vi.fn() },
    useFocusEffect: (callback: () => void | (() => void)) => useEffect(callback, [callback]),
    useIsFocused: () => true,
    useLocalSearchParams: () => searchParams,
  };
});
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0 }),
}));
vi.mock("@/features/circle/circle-player-pool", () => ({
  circlePlayerPool: { activateFeed: vi.fn(), conditionalRelease: vi.fn() },
}));
vi.mock("@/features/circle/use-circle-blocked-users", () => ({
  useCircleBlockedUserIds: () => blockedUsers,
}));
vi.mock("@/features/circle/use-circle-feed-paging", () => ({
  CIRCLE_FEED_DRAW_DISTANCE_MULTIPLIER: 1.25,
  useCircleFeedPaging: () => ({}),
}));
vi.mock("@/features/circle/components/CircleVideoCard", () => ({
  CircleVideoCard: () => null,
}));
vi.mock("@/features/circle/components/CircleFeedSkeleton", () => ({
  CircleFeedSkeleton: () => null,
}));
vi.mock("@/shared/ui/AsyncStates", () => ({ EmptyState: () => null }));
vi.mock("@/features/voice-room/voice-room-session", () => ({
  useVoiceRoomSessionStore: (selector: (state: { activeRoom: null; joiningRoom: null }) => unknown) =>
    selector({ activeRoom: null, joiningRoom: null }),
}));
vi.mock("@/shared/theme/typography", () => ({ SYSTEM_FONT: "System" }));
vi.mock("@/features/circle/circle.api", () => ({ fetchCircleSearchPage: vi.fn() }));

describe("CircleSearchResultsScreen", () => {
  it("从瀑布流点击视频进入时，定位完成前不播放第一条视频", async () => {
    searchParams.videoId = "target-video";
    frameCallbacks.length = 0;
    vi.stubGlobal("requestAnimationFrame", (callback: (timestamp: number) => void) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);

    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(<CircleSearchResultsScreen />);
    });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({
        nativeEvent: { layout: { height: 800 } },
      });
    });

    const list = renderer!.root.findByType(FlashListHost);
    expect(list.props.initialScrollIndex).toBe(1);
    const firstCardBeforePosition = list.props.renderItem({ item: list.props.data[0], index: 0 }).props;
    expect(firstCardBeforePosition.active).toBe(false);
    expect(firstCardBeforePosition.isCurrent).toBe(false);
    const targetCardBeforePosition = list.props.renderItem({ item: list.props.data[1], index: 1 }).props;
    expect(targetCardBeforePosition.active).toBe(true);
    expect(targetCardBeforePosition.isCurrent).toBe(true);
    expect(targetCardBeforePosition.playing).toBe(true);

    await act(async () => {
      frameCallbacks.splice(0).forEach((callback) => callback(0));
    });
    const targetCardAfterPosition = list.props.renderItem({ item: list.props.data[1], index: 1 }).props;
    expect(targetCardAfterPosition.active).toBe(true);
    expect(targetCardAfterPosition.isCurrent).toBe(true);

    await act(async () => renderer?.unmount());
    searchParams.videoId = undefined;
  });

  it("路由参数延迟到达时也不会先播放第一条视频", async () => {
    searchParams.videoId = undefined;
    frameCallbacks.length = 0;
    vi.stubGlobal("requestAnimationFrame", (callback: (timestamp: number) => void) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);

    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(<CircleSearchResultsScreen />);
    });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({
        nativeEvent: { layout: { height: 800 } },
      });
    });

    searchParams.videoId = "target-video";
    await act(async () => {
      renderer?.update(<CircleSearchResultsScreen />);
    });
    const list = renderer!.root.findByType(FlashListHost);
    expect(list.props.initialScrollIndex).toBe(1);
    const firstCardBeforePosition = list.props.renderItem({ item: list.props.data[0], index: 0 }).props;
    expect(firstCardBeforePosition.active).toBe(false);

    await act(async () => {
      frameCallbacks.splice(0).forEach((callback) => callback(0));
    });
    const targetCardAfterPosition = list.props.renderItem({ item: list.props.data[1], index: 1 }).props;
    expect(targetCardAfterPosition.active).toBe(true);

    await act(async () => renderer?.unmount());
    searchParams.videoId = undefined;
  });

  it("首次进入话题结果页时自动播放第一条视频", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(<CircleSearchResultsScreen />);
    });
    await act(async () => {
      renderer?.root.findAllByType(ViewHost)[0].props.onLayout({
        nativeEvent: { layout: { height: 800 } },
      });
    });

    const list = renderer!.root.findByType(FlashListHost);
    const firstCard = list.props.renderItem({ item: list.props.data[0], index: 0 }).props;
    expect(firstCard.active).toBe(true);
    expect(firstCard.playing).toBe(true);

    await act(async () => renderer?.unmount());
  });
});
