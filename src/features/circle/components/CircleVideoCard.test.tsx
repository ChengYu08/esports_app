import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import type { CircleVideoPost } from "@/features/circle/circle-data";
import { CircleVideoCard } from "./CircleVideoCard";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const coverWrites = vi.hoisted(() => [] as number[]);
const contentRenderCount = vi.hoisted(() => ({ value: 0 }));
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
    Easing: { bezier: () => undefined },
    ReduceMotion: { System: "system" },
    useSharedValue: (initial: number) => {
      const ref = useRef<{ value: number; track: boolean; get: () => number; set: (value: number) => void } | null>(null);
      if (ref.current === null) {
        ref.current = {
          value: initial,
          track: initial === 1,
          get() { return this.value; },
          set(value: number) {
            this.value = value;
            if (this.track) {
              coverWrites.push(value);
            }
          },
        };
      }
      return ref.current;
    },
    useAnimatedStyle: (style: () => unknown) => style(),
    withTiming: (value: number) => value,
    useReducedMotion: () => false,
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
vi.mock("@/shared/ui/SessionUserAvatar", () => ({ SessionUserAvatar: () => null }));
vi.mock("@/features/auth/SessionUserBadges", () => ({ SessionUserBadges: () => null }));
vi.mock("@fluentui/react-native-icons", () => ({ Add16Filled: () => null }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "test-uuid" }));
vi.mock("rn-newarch-svga-player", () => ({ RNSvgaPlayer: "Svga" }));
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
vi.mock("@/features/circle/components/CircleContentText", () => ({
  CircleContentText: () => {
    contentRenderCount.value += 1;
    return null;
  },
}));
vi.mock("@/features/circle/components/CircleMoreActionsSheet", () => ({ CircleMoreActionsSheet: "CircleMoreActionsSheet" }));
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
  content: "视频",
  tags: [],
  publishedAt: "刚刚",
  likeCount: 0,
  commentCount: 0,
};

describe("CircleVideoCard recycled cover", () => {
  it("不展示已经下线的去下单入口", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleVideoCard
          feedId="circle-home"
          post={{ ...post, orderEnabled: true } as unknown as CircleVideoPost}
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

    expect(
      renderer!.root.findAllByProps({ accessibilityLabel: "去下单" }),
    ).toHaveLength(0);
    await act(async () => renderer?.unmount());
  });

  it("用户未操作时不挂载评论和更多操作弹层", async () => {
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

    expect(
      renderer!.root.findAllByType("CircleCommentSheet" as unknown as ElementType),
    ).toHaveLength(0);
    expect(
      renderer!.root.findAllByType("CircleMoreActionsSheet" as unknown as ElementType),
    ).toHaveLength(0);
    await act(async () => renderer?.unmount());
  });

  it("评论弹层关闭时保留到退场动画结束再卸载", async () => {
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
      renderer?.root.findByProps({ accessibilityLabel: "评论" }).props.onPress();
    });
    const commentSheet = () =>
      renderer!.root.findByType("CircleCommentSheet" as unknown as ElementType);
    expect(commentSheet().props.visible).toBe(true);

    await act(async () => {
      commentSheet().props.onClose();
    });
    expect(commentSheet().props.visible).toBe(false);
    await act(async () => {
      commentSheet().props.onExited();
    });
    expect(
      renderer!.root.findAllByType("CircleCommentSheet" as unknown as ElementType),
    ).toHaveLength(0);
    await act(async () => renderer?.unmount());
  });

  it("上一页只保留播放器源，不保留第三个原生视频视图", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleVideoCard
          feedId="circle-home"
          post={post}
          bottomInset={0}
          height={800}
          active={false}
          playing={false}
          shouldPreload={false}
          shouldRetain
          onPlaybackChange={() => undefined}
        />,
      );
    });

    expect(renderer!.root.findAllByType(VideoPlayerHost)).toHaveLength(0);
    await act(async () => renderer?.unmount());
  });

  it("父级使用相同属性重渲染时跳过重卡片子树", async () => {
    contentRenderCount.value = 0;
    const onPlaybackChange = vi.fn();
    const renderCard = () => (
      <CircleVideoCard
        feedId="circle-home"
        post={post}
        bottomInset={0}
        height={800}
        active
        playing
        shouldPreload={false}
        shouldRetain={false}
        onPlaybackChange={onPlaybackChange}
      />
    );
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(renderCard());
    });
    const rendersAfterMount = contentRenderCount.value;

    await act(async () => {
      renderer?.update(renderCard());
    });

    expect(contentRenderCount.value).toBe(rendersAfterMount);
    await act(async () => renderer?.unmount());
  });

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

  it("正文最多显示两行，点击展开后打开包含完整正文和评论的底部弹窗", async () => {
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
    const contentContainer = () => renderer!.root.findByProps({ testID: "circle-content-text" });
    const hasTwoLineLimit = () => {
      const style = contentContainer().props.style as unknown[];
      return style.flat().some((item) => item !== null && item !== false && typeof item === "object" && "maxHeight" in item && item.maxHeight === 44);
    };
    expect(hasTwoLineLimit()).toBe(true);
    expect(
      (contentContainer().props.style as unknown[]).flat().some(
        (item) =>
          item !== null &&
          item !== false &&
          typeof item === "object" &&
          "height" in item,
      ),
    ).toBe(false);

    const publishTime = renderer!.root.findAll(
      (node) =>
        node.type === ("Text" as unknown as ElementType) &&
        node.props.children === "刚刚",
    )[0];
    expect(
      (publishTime.parent?.parent?.props.style as unknown[]).flat().some(
        (item) =>
          item !== null &&
          item !== false &&
          typeof item === "object" &&
          "gap" in item &&
          item.gap === 8,
      ),
    ).toBe(true);

    const measureText = renderer!.root.findAll(
      (node) => node.type === ("Text" as unknown as ElementType) && typeof node.props.onTextLayout === "function",
    )[0];
    await act(async () => {
      measureText.props.onTextLayout({ nativeEvent: { lines: [{}, {}, {}] } });
    });

    expect(hasTwoLineLimit()).toBe(true);
    expect(renderer!.root.findByProps({ accessibilityLabel: "展开全文" })).toBeDefined();
    await act(async () => {
      renderer!.root.findByProps({ accessibilityLabel: "展开全文" }).props.onPress();
    });
    expect(hasTwoLineLimit()).toBe(true);
    expect(
      renderer!.root.findByType("CircleCommentSheet" as unknown as ElementType).props.visible,
    ).toBe(true);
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
      renderer?.root.findByProps({ accessibilityLabel: "评论" }).props.onPress();
    });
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
      renderer?.root.findAllByType("Image" as unknown as ElementType)[0].props.onDisplay();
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
      renderer?.root.findAllByType("Image" as unknown as ElementType)[0].props.onDisplay();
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

  it("复用卡片加载新封面时保留旧封面，避免出现空白闪帧", async () => {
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

    const cover = renderer!.root.findAll(
      (node) => node.type === ("Image" as unknown as ElementType) && node.props.source === post.cover,
    )[0];
    expect(cover.props.recyclingKey).toBeUndefined();

    await act(async () => renderer?.unmount());
  });

  it("快速切换时首帧先到也要等新封面真正显示后再淡出", async () => {
    coverWrites.length = 0;
    let renderer: ReactTestRenderer | undefined;
    const renderCard = (id: string) => (
      <CircleVideoCard
        feedId="circle-home"
        post={{
          ...post,
          id,
          cover: { uri: `https://example.com/${id}.jpg` },
          videoUrl: `https://example.com/${id}.mp4`,
        }}
        bottomInset={0}
        height={800}
        active
        playing
        shouldPreload={false}
        shouldRetain={false}
        onPlaybackChange={() => undefined}
      />
    );
    await act(async () => {
      renderer = create(renderCard("first"));
    });
    const firstCover = renderer!.root.findAllByType("Image" as unknown as ElementType)
      .find((node) => node.props.source.uri === "https://example.com/first.jpg");
    await act(async () => firstCover?.props.onDisplay());
    await act(async () => renderer?.root.findByType(VideoPlayerHost).props.onFirstFrame());

    await act(async () => renderer?.update(renderCard("second")));
    const secondCover = renderer!.root.findAllByType("Image" as unknown as ElementType)
      .find((node) => node.props.source.uri === "https://example.com/second.jpg");
    await act(async () => renderer?.root.findByType(VideoPlayerHost).props.onFirstFrame());
    expect(coverWrites.at(-1)).not.toBe(0);

    await act(async () => secondCover?.props.onDisplay());
    expect(coverWrites.at(-1)).toBe(0);
    await act(async () => renderer?.unmount());
  });
});
