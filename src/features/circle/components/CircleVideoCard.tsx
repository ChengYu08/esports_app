import { requireLogin } from "@/shared/navigation/require-login";
import { useAuthStore } from "@esports/auth";
import { Add16Filled } from "@fluentui/react-native-icons";
import { useRecyclingState } from "@shopify/flash-list";
import {
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { StyleSheet, Text, TextLayoutEvent, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import Animated, {
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import {
  formatCircleCount,
  type CircleVideoPost,
} from "@/features/circle/circle-data";
import { usePooledCirclePlayer } from "@/features/circle/circle-player-pool";
import {
  normalizeCircleTopicName,
  splitCircleTopicText,
} from "@/features/circle/circle-topic";
import type {
  CircleFeedPage,
  ProfileCirclePage,
} from "@/features/circle/circle.api";
import {
  setCircleVideoLiked,
} from "@/features/circle/circle.api";
import {
  CircleCommentIcon,
  CircleHeartIcon,
  CircleMoreIcon,
} from "@/features/circle/components/CircleActionIcons";
import { CircleCommentSheet } from "@/features/circle/components/CircleCommentSheet";
import { CircleContentText } from "@/features/circle/components/CircleContentText";
import { CircleMoreActionsSheet } from "@/features/circle/components/CircleMoreActionsSheet";
import { CircleVideoPlayer } from "@/features/circle/components/CircleVideoPlayer";
import { CircleVideoProgressBar } from "@/features/circle/components/CircleVideoProgressBar";
import { addToBlacklist } from "@/features/mine/blacklist";
import { useToggleUserFollow } from "@/features/mine/hooks/use-user-follow";
import { SYSTEM_FONT } from "@/shared/theme/typography";
import { motionEasing } from "@/shared/motion/tokens";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";

/** 底部信息区的大致占位高度，右侧操作栏以此为基准向上排布。 */
const BOTTOM_INFO_HEIGHT = 90;
/** 与 AppTabBar 一致的内容区高度。 */
const TAB_CONTENT_HEIGHT = 58;
/** 自主声明中表示「无声明」的占位项，正文区不展示。 */
const NO_DECLARATION = "无需添加自主声明";

type CircleVideoCardProps = {
  /** 所属 feed 标识，用于全局播放器池的焦点仲裁。 */
  feedId: string;
  post: CircleVideoPost;
  bottomInset: number;
  /** 信息流可视高度，翻页依赖整屏高度定位。 */
  height: number;
  active: boolean;
  playing: boolean;
  mixWithVoiceRoom?: boolean;
  onPlaybackChange: (videoId: string, playing: boolean) => void;
  shouldPreload: boolean;
  /** 上一页卡片保留播放器，把卸载开销从翻页落定瞬间错开。 */
  shouldRetain: boolean;
  onBlockSuccess?: () => void;
};

export const CircleVideoCard = memo(function CircleVideoCard({
  feedId,
  post,
  bottomInset,
  height,
  active,
  playing,
  mixWithVoiceRoom = false,
  onPlaybackChange,
  shouldPreload,
  shouldRetain,
  onBlockSuccess,
}: CircleVideoCardProps) {
  const queryClient = useQueryClient();
  const token = useAuthStore((state) => state.accessToken);
  const currentUserId = useAuthStore((state) => state.user?.id);
  // 自己的作品：不展示关注按钮与更多操作（举报/拉黑对自己无意义）
  const isOwnPost =
    Boolean(post.authorId) && String(currentUserId ?? "") === post.authorId;
  const [liked, setLiked] = useRecyclingState(post.liked ?? false, [
    post.id,
    post.liked,
  ]);
  const likePulse = useSharedValue(1);
  const likeStateRef = useRef({ postId: post.id, liked });
  const likeIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likePulse.get() }],
  }));
  const [followed, setFollowed] = useRecyclingState(post.followed ?? false, [
    post.id,
    post.followed,
  ]);
  const [commentCount, setCommentCount] = useRecyclingState(post.commentCount, [
    post.id,
    post.commentCount,
  ]);
  const [needsExpand, setNeedsExpand] = useRecyclingState(false, [post.id]);
  const [commentSheetVisible, setCommentSheetVisible] = useRecyclingState(
    false,
    [post.id],
  );
  const [commentSheetMounted, setCommentSheetMounted] = useRecyclingState(
    false,
    [post.id],
  );
  const [moreActionsVisible, setMoreActionsVisible] = useRecyclingState(false, [
    post.id,
  ]);
  const [moreActionsMounted, setMoreActionsMounted] = useRecyclingState(false, [
    post.id,
  ]);
  const pendingActionRef = useRef<{
    kind: "report" | "block";
    authorId?: string;
    author: string;
  } | null>(null);
  const [blockTarget, setBlockTarget] = useRecyclingState<{
    userId: string;
    nickname: string;
  } | null>(null, [post.id]);
  const blockingRef = useRef(false);
  const [playError, setPlayError] = useRecyclingState(false, [post.id, active]);
  const [playerAttempt, setPlayerAttempt] = useRecyclingState(0, [post.id]);
  const [scrubbing, setScrubbing] = useRecyclingState(false, [post.id, active]);
  const { slot: poolSlot, player: poolPlayer } = usePooledCirclePlayer({
    feedId,
    post,
    inWindow:
      Boolean(post.videoUrl) && (active || shouldPreload || shouldRetain),
    preload: shouldPreload,
    forceReload: playerAttempt,
  });
  const coverOpacity = useSharedValue(1);
  const frameReadyRef = useRef(false);
  const coverAnimatedStyle = useAnimatedStyle(() => ({
    opacity: coverOpacity.get(),
  }));
  const updateFeedPosts = (
    update: (item: CircleVideoPost) => CircleVideoPost,
  ) => {
    for (const queryKey of [["circle-feed"], ["circle-search"]] as const) {
      queryClient.setQueriesData<InfiniteData<CircleFeedPage>>(
        { queryKey },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              list: page.list.map((item) =>
                item.id === post.id ? update(item) : item,
              ),
            })),
          },
      );
    }
  };
  const updateProfilePosts = (
    update: (
      item: ProfileCirclePage["list"][number],
    ) => ProfileCirclePage["list"][number],
  ) => {
    for (const queryKey of [
      ["profile-circle"],
      ["circle-user-videos"],
    ] as const) {
      queryClient.setQueriesData<InfiniteData<ProfileCirclePage>>(
        { queryKey },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              list: page.list.map((item) =>
                item.id === post.id ? update(item) : item,
              ),
            })),
          },
      );
    }
  };
  const likeMutation = useMutation({
    mutationFn: (nextLiked: boolean) => {
      if (!token) {
        throw new Error("请先登录");
      }
      return setCircleVideoLiked({ videoId: post.id, liked: nextLiked, token });
    },
    onSuccess: (serverLiked) => {
      setLiked(serverLiked);
      const nextLikeCount = Math.max(
        0,
        post.likeCount + Number(serverLiked) - Number(post.liked ?? false),
      );
      updateFeedPosts((item) => ({
        ...item,
        liked: serverLiked,
        likeCount: nextLikeCount,
      }));
      updateProfilePosts((item) => ({
        ...item,
        liked: serverLiked,
        likeCount: nextLikeCount,
      }));
    },
    onError: (error) => {
      showToast(error instanceof Error ? error.message : "点赞操作失败");
    },
  });
  const followMutation = useToggleUserFollow();
  const actionBarBottom = TAB_CONTENT_HEIGHT + bottomInset + BOTTOM_INFO_HEIGHT;
  const bottomPadding = TAB_CONTENT_HEIGHT + bottomInset + 12;
  const progressBottom = TAB_CONTENT_HEIGHT + bottomInset - 8;
  const contentTopics = new Set(
    splitCircleTopicText(post.content).flatMap((segment) =>
      segment.topic ? [segment.topic] : [],
    ),
  );
  const extraTags = post.tags.filter(
    (tag) => !contentTopics.has(normalizeCircleTopicName(tag)),
  );
  const declarationText = (post.declaration ?? [])
    .filter((item) => item && item !== NO_DECLARATION)
    .join("、");

  useEffect(() => {
    const previous = likeStateRef.current;
    if (previous.postId !== post.id) {
      likeStateRef.current = { postId: post.id, liked };
      likePulse.set(1);
      return;
    }
    if (previous.liked === liked) {
      return;
    }
    likeStateRef.current = { postId: post.id, liked };
    likePulse.set(
      withSequence(
        withTiming(liked ? 1.15 : 0.92, {
          duration: 70,
          easing: motionEasing.out,
          reduceMotion: ReduceMotion.System,
        }),
        withTiming(1, {
          duration: 80,
          easing: motionEasing.out,
          reduceMotion: ReduceMotion.System,
        }),
      ),
    );
  }, [likePulse, liked, post.id]);

  // 仅换视频或换播放器时恢复封面，等待当前视频首帧确认后再淡出。
  useLayoutEffect(() => {
    frameReadyRef.current = false;
    cancelAnimation(coverOpacity);
    coverOpacity.set(1);
  }, [coverOpacity, playerAttempt, poolSlot, post.id]);

  useEffect(() => {
    if (!active && !shouldPreload && !shouldRetain) {
      frameReadyRef.current = false;
      cancelAnimation(coverOpacity);
      coverOpacity.set(1);
    } else if (active && frameReadyRef.current) {
      coverOpacity.set(withTiming(0, { duration: 180 }));
    }
  }, [
    active,
    coverOpacity,
    playerAttempt,
    post.id,
    shouldPreload,
    shouldRetain,
  ]);

  const handlePlayerReady = useCallback(() => {
    frameReadyRef.current = true;
    setPlayError(false);
    if (active) {
      coverOpacity.set(withTiming(0, { duration: 180 }));
    }
  }, [active, coverOpacity, setPlayError]);
  const handlePlayerError = useCallback(() => {
    frameReadyRef.current = false;
    setPlayError(true);
    onPlaybackChange(post.id, false);
    cancelAnimation(coverOpacity);
    coverOpacity.set(1);
  }, [coverOpacity, onPlaybackChange, post.id, setPlayError]);

  const handlePlay = () => {
    if (playError) {
      setPlayError(false);
      setPlayerAttempt((attempt) => attempt + 1);
      onPlaybackChange(post.id, true);
      return;
    }
    onPlaybackChange(post.id, !playing);
  };
  const handleLike = () => {
    if (!requireLogin() || likeMutation.isPending) {
      return;
    }
    likeMutation.mutate(!liked);
  };
  const handleComment = () => {
    // 弹窗是 Modal 覆盖层，不改变卡片尺寸；跳过父列表重排，避免上滑动画起始帧与整树布局抢主线程导致卡顿
    setCommentSheetMounted(true, true);
    setCommentSheetVisible(true, true);
  };
  const handleMoreActions = () => {
    setMoreActionsMounted(true, true);
    setMoreActionsVisible(true, true);
  };
  const handleReport = () => {
    pendingActionRef.current = {
      kind: "report",
      authorId: post.authorId,
      author: post.author,
    };
    setMoreActionsVisible(false, true);
  };
  const handleBlock = () => {
    pendingActionRef.current = {
      kind: "block",
      authorId: post.authorId,
      author: post.author,
    };
    setMoreActionsVisible(false, true);
  };
  const handleMoreActionsExited = () => {
    const target = pendingActionRef.current;
    pendingActionRef.current = null;
    if (!target) {
      return;
    }
    if (!requireLogin()) {
      return;
    }
    if (!target.authorId) {
      showToast("缺少操作对象");
      return;
    }
    if (target.kind === "block") {
      if (String(currentUserId ?? "") === target.authorId) {
        showToast("不能拉黑自己");
        return;
      }
      setBlockTarget({ userId: target.authorId, nickname: target.author });
      return;
    }
    router.push({
      pathname: "/report",
      params: { userId: target.authorId, nickname: target.author },
    });
  };
  const handleConfirmBlock = () => {
    if (!blockTarget || blockingRef.current) {
      return;
    }
    const target = blockTarget;
    const currentToken = useAuthStore.getState().accessToken;
    if (!currentToken) {
      setBlockTarget(null);
      requireLogin();
      return;
    }
    blockingRef.current = true;
    setBlockTarget(null);
    requestAnimationFrame(() => {
      addToBlacklist(target, currentToken)
        .then(() => {
          onBlockSuccess?.();
          showToast("已拉黑该用户");
        })
        .catch((error: unknown) => {
          showToast(error instanceof Error ? error.message : "拉黑失败");
        })
        .finally(() => {
          blockingRef.current = false;
        });
    });
  };
  /** 测量完整正文行数，超过两行才展示“展开”入口。 */
  const handleContentMeasure = (event: TextLayoutEvent) => {
    setNeedsExpand(event.nativeEvent.lines.length > 2);
  };
  const handleFollow = () => {
    if (!requireLogin() || followMutation.isPending) {
      return;
    }
    if (!token || !currentUserId || !post.authorId) {
      showToast("关注作者失败");
      return;
    }
    followMutation.mutate(
      {
        followUserId: post.authorId,
        currentlyFollowed: followed,
        token,
        viewerUserId: String(currentUserId),
      },
      {
        onSuccess: (state) => {
          setFollowed(state.followed);
          showToast(state.followed ? "关注成功" : "已取消关注");
        },
        onError: (error) => {
          showToast(error instanceof Error ? error.message : "关注操作失败");
        },
      },
    );
  };
  const handleOrder = () => {
    showToast("下单功能开发中");
  };

  return (
    <View style={[styles.card, { height }]}>
      {poolPlayer && poolSlot !== null && (active || shouldPreload) ? (
        <CircleVideoPlayer
          key={`${post.id}:${poolSlot}:${playerAttempt}`}
          player={poolPlayer}
          slot={poolSlot}
          post={post}
          active={active}
          shouldPlay={active && playing}
          mixWithVoiceRoom={mixWithVoiceRoom}
          token={token ?? undefined}
          onFirstFrame={handlePlayerReady}
          onError={handlePlayerError}
        />
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.coverOverlay,
          coverAnimatedStyle,
        ]}
      >
        <Image
          source={post.cover}
          transition={0}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
        />
      </Animated.View>
      {active ? (
        <Pressable
          accessibilityLabel={playing ? "暂停视频" : "播放视频"}
          disabled={scrubbing}
          onPress={handlePlay}
          style={styles.playButton}
        >
          {playError ? (
            <Text style={styles.retryText}>播放失败，点击重试</Text>
          ) : !playing || scrubbing ? (
            <Image
              source={require("../../../../assets/svgs/circle-play.svg")}
              style={styles.playIcon}
            />
          ) : null}
        </Pressable>
      ) : null}

      {!scrubbing ? (
        <View style={[styles.actionBar, { bottom: actionBarBottom }]}>
          <View style={styles.avatarItem}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`查看${post.author}的主页`}
              disabled={!post.authorId}
              onPress={() => {
                if (!post.authorId) {
                  return;
                }
                onPlaybackChange(post.id, false);
                router.push({
                  pathname: "/profile",
                  params: { userId: post.authorId },
                });
              }}
            >
              <Image
                source={post.avatar}
                style={styles.avatar}
                contentFit="cover"
              />
            </Pressable>
            {!followed && !isOwnPost ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`关注${post.author}`}
                disabled={!post.authorId}
                onPress={handleFollow}
                style={styles.followBadge}
              >
                <View style={styles.followBadgeBg}>
                  <Add16Filled color="#FFFFFF" style={styles.followIcon} />
                </View>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityLabel="点赞"
            haptic="selection"
            style={styles.actionItem}
            onPress={handleLike}
          >
            <Animated.View style={likeIconStyle}>
              <CircleHeartIcon color={liked ? "#FE4267" : "#FFFFFF"} />
            </Animated.View>
            <Text style={styles.actionCount}>
              {formatCircleCount(
                Math.max(
                  0,
                  post.likeCount + Number(liked) - Number(post.liked ?? false),
                ),
              )}
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel="评论"
            style={styles.actionItem}
            onPress={handleComment}
          >
            <CircleCommentIcon color="#FFFFFF" />
            <Text style={styles.actionCount}>
              {formatCircleCount(commentCount)}
            </Text>
          </Pressable>
          {!isOwnPost ? (
            <Pressable
              accessibilityLabel="更多操作"
              accessibilityRole="button"
              style={styles.actionItem}
              onPress={handleMoreActions}
            >
              <CircleMoreIcon color="#FFFFFF" />
              <Text style={styles.actionCount}>更多</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <LinearGradient
        colors={["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.7)"]}
        style={[styles.bottomGradient, { paddingBottom: bottomPadding }]}
        pointerEvents="none"
      />
      {!scrubbing ? (
        <View style={[styles.bottomInfo, { paddingBottom: bottomPadding }]}>
          <View style={styles.contentGroup}>
            {post.orderEnabled ? (
              <Pressable accessibilityLabel="去下单" onPress={handleOrder}>
                <LinearGradient
                  colors={["#FF8C6C", "#F92E7F"]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.orderTag}
                >
                  <Text style={styles.orderTagText}>去下单</Text>
                </LinearGradient>
              </Pressable>
            ) : null}
            <Text style={styles.title}>{post.author}</Text>
            {post.headline ? (
              <Text style={styles.headline}>{post.headline}</Text>
            ) : null}
            <View style={styles.contentRow}>
              <View
                testID="circle-content-text"
                style={[styles.contentContainer, styles.collapsedContent]}
              >
                <CircleContentText
                  content={post.content}
                  style={styles.content}
                  linkStyle={styles.tags}
                  mentionStyle={styles.mention}
                  mentions={post.mentions}
                  tags={extraTags}
                />
              </View>
              {needsExpand ? (
                <Pressable
                  accessibilityLabel="展开全文"
                  onPress={handleComment}
                >
                  <Text style={styles.expand}>展开</Text>
                </Pressable>
              ) : null}
              <View pointerEvents="none" style={styles.contentMeasure}>
                <Text
                  onTextLayout={handleContentMeasure}
                  style={styles.content}
                >
                  {post.content}
                  <Text style={styles.tags}> {extraTags.join(" ")}</Text>
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.meta}>{post.publishedAt}</Text>
            {declarationText ? (
              <Text style={[styles.meta, styles.declaration]}>
                作者声明：{declarationText}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {active &&
      poolPlayer &&
      poolSlot !== null &&
      post.videoUrl ? (
        <CircleVideoProgressBar
          key={`${post.id}:${poolSlot}`}
          player={poolPlayer}
          slot={poolSlot}
          postId={post.id}
          videoUrl={post.videoUrl}
          active={active}
          playing={playing}
          bottom={progressBottom}
          onScrubbingChange={setScrubbing}
        />
      ) : null}

      {commentSheetMounted ? (
        <CircleCommentSheet
          visible={commentSheetVisible}
          onClose={() => {
            setCommentSheetVisible(false, true);
          }}
          onExited={() => {
            setCommentSheetMounted(false, true);
          }}
          post={post}
          commentCount={commentCount}
          onCommentPublished={() => {
            const nextCommentCount = commentCount + 1;
            setCommentCount(nextCommentCount);
            updateFeedPosts((item) => ({
              ...item,
              commentCount: nextCommentCount,
            }));
            updateProfilePosts((item) => ({
              ...item,
              commentCount: nextCommentCount,
            }));
          }}
          followed={followed}
          onToggleFollow={handleFollow}
          token={token ?? undefined}
        />
      ) : null}
      {moreActionsMounted ? (
        <CircleMoreActionsSheet
          visible={moreActionsVisible}
          onClose={() => {
            setMoreActionsVisible(false, true);
          }}
          onExited={() => {
            setMoreActionsMounted(false, true);
            handleMoreActionsExited();
          }}
          onReport={handleReport}
          onBlock={handleBlock}
        />
      ) : null}
      {blockTarget ? (
        <AppPrompt
          visible
          title="拉黑提示"
          message="拉黑后，您将看不到该用户的盼友圈视频，也无法收到对方的私信或互相下单。"
          cancelText="取消"
          confirmText="确认拉黑"
          onCancel={() => {
            setBlockTarget(null);
          }}
          onConfirm={handleConfirmBlock}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { width: "100%", backgroundColor: "#000000", overflow: "hidden" },
  // 保留旧封面直到新图加载完成，避免复用卡片时出现黑帧或旧视频帧。
  coverOverlay: { zIndex: 1 },
  playButton: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  playIcon: { width: 88, height: 88 },
  retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  actionBar: {
    position: "absolute",
    right: 0,
    zIndex: 4,
    paddingHorizontal: 8,
    paddingVertical: 16,
    gap: 16,
  },
  actionItem: { alignItems: "center" },
  avatarItem: {
    width: 48,
    height: 60,
    alignItems: "center",
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  followBadge: { marginTop: -12 },
  followBadgeBg: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: "#FE1F4C",
    alignItems: "center",
    justifyContent: "center",
  },
  followIcon: { width: 16, height: 16 },
  actionCount: {
    fontFamily: SYSTEM_FONT,
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
    textAlign: "center",
  },
  bottomGradient: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "flex-end",
  },
  bottomInfo: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 3,
    paddingHorizontal: 16,
    gap: 8,
  },
  contentGroup: { gap: 4 },
  orderTag: {
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 3,
    justifyContent: "center",
  },
  orderTagText: {
    fontFamily: SYSTEM_FONT,
    color: "#FFFFFF",
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "500",
  },
  title: {
    fontFamily: SYSTEM_FONT,
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
  },
  headline: {
    fontFamily: SYSTEM_FONT,
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
    maxWidth: "60%",
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  contentContainer: { flex: 1 },
  content: {
    fontFamily: SYSTEM_FONT,
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  // 收起态最多展示两行，短文案按实际高度收缩，避免与发布时间之间出现额外留白。
  collapsedContent: { maxHeight: 44, overflow: "hidden" },
  tags: { color: "#99B6FF" },
  // 深色视频背景上 @用户 用金色高亮（对齐 PC），与浅蓝话题区分且可读。
  mention: { color: "#FFD04D", fontWeight: "500" },
  contentMeasure: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    opacity: 0,
  },
  expand: {
    fontFamily: SYSTEM_FONT,
    color: "rgba(255, 255, 255, 0.6)",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 15,
  },
  meta: {
    fontFamily: SYSTEM_FONT,
    color: "rgba(255, 255, 255, 0.6)",
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "400",
  },
  // 作者声明需要换行，且距离屏幕右侧预留 50（避开右侧操作栏）。
  declaration: { flexShrink: 1, paddingRight: 50 },
});
