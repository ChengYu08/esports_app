import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import type { CircleVideoPost } from "@/features/circle/circle-data";
import { CircleVideoCard } from "./CircleVideoCard";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const coverWrites = vi.hoisted(() => [] as number[]);
const VideoPlayerHost = "CircleVideoPlayer" as unknown as ElementType;

vi.mock("react-native", () => ({
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: {
    absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    create: (styles: unknown) => styles,
  },
  Text: "Text",
  View: "View",
}));
vi.mock("react-native-reanimated", async () => {
  const { useRef } = await import("react");
  return {
    default: { View: "AnimatedView" },
    cancelAnimation: () => undefined,
    useSharedValue: (initial: number) => {
      const ref = useRef<{ value: number; get: () => number; set: (value: number) => void } | null>(null);
      if (ref.current === null) {
        ref.current = {
          value: initial,
          get() { return this.value; },
          set(value: number) {
            this.value = value;
            coverWrites.push(value);
          },
        };
      }
      return ref.current;
    },
    useAnimatedStyle: (style: () => unknown) => style(),
    withTiming: (value: number) => value,
  };
});
vi.mock("@shopify/flash-list", async () => {
  const { useState } = await import("react");
  return { useRecyclingState: useState };
});
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ isPending: false, mutate: vi.fn() }),
  useQueryClient: () => ({ setQueriesData: vi.fn(), invalidateQueries: vi.fn() }),
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { accessToken: null; user: null }) => unknown) =>
    selector({ accessToken: null, user: null }),
}));
vi.mock("@fluentui/react-native-icons", () => ({ Add16Filled: () => null }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/features/circle/circle-player-pool", () => ({
  usePooledCirclePlayer: () => ({ slot: 0, player: {} }),
}));
vi.mock("@/features/circle/circle.api", () => ({
  setCircleAuthorFollowed: vi.fn(),
  setCircleVideoLiked: vi.fn(),
}));
vi.mock("@/features/circle/components/CircleActionIcons", () => ({
  CircleCommentIcon: () => null,
  CircleHeartIcon: () => null,
  CircleMoreIcon: () => null,
}));
vi.mock("@/features/circle/components/CircleCommentSheet", () => ({ CircleCommentSheet: "CircleCommentSheet" }));
vi.mock("@/features/circle/components/CircleContentText", () => ({ CircleContentText: () => null }));
vi.mock("@/features/circle/components/CircleMoreActionsSheet", () => ({ CircleMoreActionsSheet: () => null }));
vi.mock("@/features/circle/components/CircleVideoPlayer", () => ({ CircleVideoPlayer: "CircleVideoPlayer" }));
vi.mock("@/features/circle/components/CircleVideoProgressBar", () => ({ CircleVideoProgressBar: () => null }));
vi.mock("@/features/mine/blacklist", () => ({ addToBlacklist: vi.fn() }));
vi.mock("@/features/mine/hooks/use-user-follow", () => ({
  useToggleUserFollow: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@/shared/navigation/require-login", () => ({ requireLogin: () => true }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: () => null }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/shared/theme/typography", () => ({ SYSTEM_FONT: "System" }));
vi.mock("@/features/circle/circle-data", () => ({ formatCircleCount: String }));

const post: CircleVideoPost = {
  id: "first",
  videoUrl: "https://example.com/first.mp4",
  cover: { uri: "https://example.com/first.jpg" },
  avatar: { uri: "https://example.com/avatar.jpg" },
  author: "作者",
  orderEnabled: false,
  content: "视频",
  tags: [],
  publishedAt: "刚刚",
  likeCount: 0,
  commentCount: 0,
};

describe("CircleVideoCard recycled cover", () => {
  it("底部标题最大宽度为屏幕内容区的六成", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleVideoCard
          feedId="circle-home"
          post={{ ...post, headline: "这是一条很长的视频标题" }}
          bottomInset={0}
          height={800}
          active
          playing
          shouldPreload={false}
          shouldRetain={false}
          onPlaybackChange={() => undefined}
        />,
      );
    });

    const headline = renderer!.root.findAll(
      (node) =>
        node.type === ("Text" as unknown as ElementType) &&
        node.props.children === "这是一条很长的视频标题",
    )[0];
    expect(headline.props.style.maxWidth).toBe("60%");
    await act(async () => renderer?.unmount());
  });

  it("右侧操作栏层级高于底部信息区", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleVideoCard
          feedId="circle-home"
          post={post}
          bottomInset={0}
          height={800}
          active
          playing
          shouldPreload={false}
          shouldRetain={false}
          onPlaybackChange={() => undefined}
        />,
      );
    });

    const styleZIndex = (style: unknown) => {
      const styles = Array.isArray(style) ? style.flat() : [style];
      return styles.reduce<number>(
        (highest, item) =>
          item && typeof item === "object" && "zIndex" in item && typeof item.zIndex === "number"
            ? Math.max(highest, item.zIndex)
            : highest,
        0,
      );
    };
    const actionBar = renderer!.root.findByProps({ accessibilityLabel: "评论" }).parent;
    const publishedAt = renderer!.root.findAll(
      (node) => node.type === ("Text" as unknown as ElementType) && node.props.children === "刚刚",
    )[0];
    const bottomInfo = publishedAt.parent?.parent;

    expect(actionBar).not.toBeNull();
    expect(bottomInfo).not.toBeNull();
    expect(styleZIndex(actionBar!.props.style)).toBeGreaterThan(
      styleZIndex(bottomInfo!.props.style),
    );
    await act(async () => renderer?.unmount());
  });

  it("正文行数测量不会改变滑动时底部文案区域的高度", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleVideoCard
          feedId="circle-home"
          post={{ ...post, content: "较长的视频文案" }}
          bottomInset={0}
          height={800}
          active
          playing
          shouldPreload={false}
          shouldRetain={false}
          onPlaybackChange={() => undefined}
        />,
      );
    });
    const contentScroll = () => renderer!.root.findByType("ScrollView" as unknown as ElementType);
    const hasTwoLineHeight = () => {
      const style = contentScroll().props.style as unknown[];
      return style.flat().some((item) => item !== null && item !== false && typeof item === "object" && "height" in item && item.height === 44);
    };
    expect(hasTwoLineHeight()).toBe(true);

    const measureText = renderer!.root.findAll(
      (node) => node.type === ("Text" as unknown as ElementType) && typeof node.props.onTextLayout === "function",
    )[0];
    await act(async () => {
      measureText.props.onTextLayout({ nativeEvent: { lines: [{}, {}, {}] } });
    });

    expect(hasTwoLineHeight()).toBe(true);
    expect(renderer!.root.findByProps({ accessibilityLabel: "展开全文" })).toBeDefined();
    await act(async () => renderer?.unmount());
  });

  it("已点赞的视频显示接口返回的数量，发布评论后同步卡片计数", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleVideoCard
          feedId="circle-home"
          post={{ ...post, liked: true, likeCount: 10, commentCount: 2 }}
          bottomInset={0}
          height={800}
          active
          playing
          shouldPreload={false}
          shouldRetain={false}
          onPlaybackChange={() => undefined}
        />,
      );
    });
    const actionText = (label: string) => renderer!.root.findByProps({ accessibilityLabel: label })
      .findByType("Text" as unknown as ElementType).props.children;
    expect(actionText("点赞")).toBe("10");
    expect(actionText("评论")).toBe("2");
    await act(async () => {
      renderer?.root.findByType("CircleCommentSheet" as unknown as ElementType).props.onCommentPublished();
    });
    expect(actionText("评论")).toBe("3");
    await act(async () => renderer?.unmount());
  });

  it("卡片复用到下一条视频时等待新视频首帧再淡出封面", async () => {
    coverWrites.length = 0;
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleVideoCard
          feedId="circle-home"
          post={post}
          bottomInset={0}
          height={800}
          active
          playing
          shouldPreload={false}
          shouldRetain={false}
          onPlaybackChange={() => undefined}
        />,
      );
    });
    await act(async () => {
      renderer?.root.findByType(VideoPlayerHost).props.onFirstFrame();
    });
    expect(coverWrites.at(-1)).toBe(0);

    await act(async () => {
      renderer?.update(
        <CircleVideoCard
          feedId="circle-home"
          post={{ ...post, id: "second", videoUrl: "https://example.com/second.mp4" }}
          bottomInset={0}
          height={800}
          active
          playing
          shouldPreload={false}
          shouldRetain={false}
          onPlaybackChange={() => undefined}
        />,
      );
    });
    expect(coverWrites.at(-1)).toBe(1);

    await act(async () => renderer?.unmount());
  });

  it("同一视频仍在播放窗口时切换激活状态不会重显封面", async () => {
    coverWrites.length = 0;
    let renderer: ReactTestRenderer | undefined;
    const renderCard = (active: boolean, shouldRetain: boolean) => (
      <CircleVideoCard
        feedId="circle-home"
        post={post}
        bottomInset={0}
        height={800}
        active={active}
        playing
        shouldPreload={false}
        shouldRetain={shouldRetain}
        onPlaybackChange={() => undefined}
      />
    );
    await act(async () => {
      renderer = create(renderCard(true, false));
    });
    await act(async () => {
      renderer?.root.findByType(VideoPlayerHost).props.onFirstFrame();
    });
    expect(coverWrites.at(-1)).toBe(0);
    const writesBeforeSwipe = coverWrites.length;

    await act(async () => {
      renderer?.update(renderCard(false, true));
    });
    await act(async () => {
      renderer?.update(renderCard(true, false));
    });
    expect(coverWrites.slice(writesBeforeSwipe)).not.toContain(1);

    await act(async () => renderer?.unmount());
  });
});
