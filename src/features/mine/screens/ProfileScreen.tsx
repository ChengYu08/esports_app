import { UserPrettyNumber } from "@/shared/ui/UserPrettyNumber";
import { UserNickname } from "@/features/auth/UserNickname";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { UserAvatar as ReviewUserAvatar } from "@/shared/ui/UserAvatar";
import { UserBadges } from "@/shared/ui/UserBadges";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { JoinClubEntry } from "@/features/mine/components/JoinClubEntry";
import { ProfileGiftWall } from "@/features/gift/components/ProfileGiftWall";
import { CachedImage } from "@/shared/ui/CachedImage";
import { createHorizontalSwipeLock } from "@/shared/ui/horizontal-swipe-lock";
import {
  HorizontalSwipePriorityContext,
  useHorizontalSwipePriority,
} from "@/shared/ui/HorizontalSwipePriority";
import { createPagerSelection } from "@/shared/ui/pager-selection";
import { useAuthStore } from "@esports/auth";
import {
  ChevronLeft24Regular,
  MoreHorizontal24Regular,
  Star16Filled,
  Star16Regular,
} from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
} from "react";
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import PagerView from "react-native-pager-view";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useEvent,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useQueryClient } from "@tanstack/react-query";

import { formatCircleCount } from "@/features/circle/circle-data";
import type { ProfileCirclePost } from "@/features/circle/circle.api";
import { deleteMyCircleVideo } from "@/features/circle/circle.api";
import { CircleCommentHeartIcon } from "@/features/circle/components/CircleActionIcons";
import { useCircleBlockedUserIds } from "@/features/circle/use-circle-blocked-users";
import { SYSTEM_FONT } from "@/shared/theme/typography";
import {
  getProfileTabs,
  PROFILE_TABS,
  resolveProfileTab,
  type ProfileTab,
} from "@/features/mine/profile-tabs";

import {
  getFirstProfileGameId,
  getProfileRouteParams,
} from "@/features/mine/api/profile.contract";
import type {
  ProfileDetail,
  ProfileGame,
  ProfileGameDetail,
  ProfileReview,
  ProfileSkillCard,
} from "@/features/mine/api/profile.types";
import {
  addToBlacklist,
  isUserBlacklisted,
  removeFromBlacklist,
  subscribeBlacklist,
} from "@/features/mine/blacklist";
import { CompanionOrderSheet } from "@/features/mine/components/CompanionOrderSheet";
import { ProfileActionsSheet } from "@/features/mine/components/ProfileActionsSheet";
import {
  ProfileCircleSkeleton,
  ProfileGameSkeleton,
  ProfileSkeleton,
} from "@/features/mine/components/ProfileSkeleton";
import type { PendingCompanionPayment } from "@/features/mine/api/companion-order.api";
import { StarPaymentSheet } from "@/features/mine/components/StarPaymentSheet";
import {
  useProfileCirclePosts,
  useProfileDetail,
  useProfileGameDetail,
  useProfileReviews,
} from "@/features/mine/hooks/use-profile-data";
import {
  useToggleUserFollow,
  useUserFollowState,
} from "@/features/mine/hooks/use-user-follow";
import { createImagePreviewParams } from "@/features/mine/image-preview.params";
import { createProfileAvatarPreviewParams } from "@/features/mine/profile-avatar-preview";
import { createProfileChatParams } from "@/features/mine/profile-chat";
import { calculateAge } from "@/features/mine/profile-utils";
import { afterOrderPaidOpenChat } from "@/features/order/notify-order-paid";
import { invalidateOrderQueries } from "@/features/order/order-query";
import { useVoicePlayer } from "@/shared/audio/use-voice-player";
import { VoicePlayButton } from "@/shared/audio/VoicePlayButton";
import { requireLogin } from "@/shared/navigation/require-login";
import { showToast } from "@/shared/ui/app-toast";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { EmptyState } from "@/shared/ui/AsyncStates";

const fallbackAvatar = require("../../../../assets/mine/mine-avatar.png");
const maleIcon = require("../../../../assets/svgs/gender-male.svg");
const femaleIcon = require("../../../../assets/svgs/gender-female.svg");
const backIcon = require("../../../../assets/svgs/icon-back.svg");
const clubIcon = require("../../../../assets/svgs/profile-club-flag.svg");
const arrowDownIcon = require("../../../../assets/svgs/intro-toggle.svg");
const gameFallbackIcon = require("../../../../assets/svgs/game.svg");
const idleStatusIcon = require("../../../../assets/svgs/club-status-idle.svg");
const playingStatusIcon = require("../../../../assets/svgs/club-status-playing.svg");
const NAV_BAR_CONTENT_HEIGHT = 44;
const PROFILE_IDENTITY_TOP_GAP = 12;
// 共享头部的标签行高度（styles.tabsBar），用于头部塌陷位移与列表内容 padding 的计算
const PROFILE_TABS_BAR_HEIGHT = 48;
const PROFILE_PAGE_POSITIONS = PROFILE_TABS.map((_, index) => index);
type ProfileListItem = { key: string; content: ReactElement };

const profileKeyExtractor = (item: ProfileListItem) => item.key;
const profileRenderItem = ({ item }: { item: ProfileListItem }) => item.content;

const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

// 阈值淡入淡出的 animated 样式：每个使用处独立一份（不共享同一 animated style 对象）。
// 技能/评价两页各有自己的滚动进度，按 pager 当前进度在两份进度间插值，
// 横滑切换时导航栏渐隐跟着"正在进入的那一页"平滑过渡，不会突跳。
// inverse=true 用于列表内标签行：封面未布局时默认头部淡入值恒为 0，其反向值恒为 1。
function useHeaderFade(
  scrollSkill: SharedValue<number>,
  scrollReview: SharedValue<number>,
  scrollGift: SharedValue<number>,
  scrollCircle: SharedValue<number>,
  pagerProgress: SharedValue<number>,
  coverHeight: number,
  topInset: number,
  inverse: boolean,
) {
  return useAnimatedStyle(() => {
    if (coverHeight === 0) {
      return { opacity: inverse ? 1 : 0 };
    }
    const fadeStart = coverHeight - topInset - NAV_BAR_CONTENT_HEIGHT;
    const skillProgress = interpolate(
      scrollSkill.value,
      [fadeStart - 1, fadeStart],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const reviewProgress = interpolate(
      scrollReview.value,
      [fadeStart - 1, fadeStart],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const circleProgress = interpolate(
      scrollCircle.value,
      [fadeStart - 1, fadeStart],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const giftProgress = interpolate(
      scrollGift.value,
      [fadeStart - 1, fadeStart],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const progress = interpolate(
      pagerProgress.value,
      PROFILE_PAGE_POSITIONS,
      [skillProgress, reviewProgress, giftProgress, circleProgress],
    );
    return { opacity: inverse ? 1 - progress : progress };
  }, [
    coverHeight,
    inverse,
    pagerProgress,
    scrollCircle,
    scrollGift,
    scrollReview,
    scrollSkill,
    topInset,
  ]);
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const user = useAuthStore((state) => state.user);
  const isCompanionSelf = useAuthStore((state) => state.isCompanion);
  const route = useLocalSearchParams<{
    clubId?: string | string[];
    userId?: string | string[];
    initialTab?: string | string[];
    fromSearch?: string | string[];
    reorderGame?: string;
    reorderMode?: string;
    reorderLevel?: string;
    reorderService?: string;
    reorderQuantity?: string;
  }>();
  const routeClubId = route.clubId;
  const routeUserId = route.userId;
  const routeParams = useMemo(
    () => getProfileRouteParams({ clubId: routeClubId, userId: routeUserId }),
    [routeClubId, routeUserId],
  );
  const isMine = !routeParams || String(user?.id ?? "") === routeParams.userId;
  // 订单/支付弹层的 token：正规 selector 订阅；JSX 里直接写 useAuthStore.getState() 会被 React Compiler
  // 视为「hook 被当普通值引用」而放弃优化整个组件
  const accessToken = useAuthStore((state) => state.accessToken);
  const profileTabs = useMemo(
    () => getProfileTabs({ isMine, isCompanion: isCompanionSelf }),
    [isCompanionSelf, isMine],
  );
  const blockedUserIds = useCircleBlockedUserIds();
  const isProfileBlocked =
    !isMine && blockedUserIds?.has(routeParams?.userId ?? "") === true;
  const [initialTab] = useState<ProfileTab>(() => {
    const requested = Array.isArray(route.initialTab) ? route.initialTab[0] : route.initialTab;
    return requested === "gift" ? "礼物墙" : "技能";
  });
  const initialPage = profileTabs.indexOf(initialTab);
  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const activeTab = resolveProfileTab(tab, profileTabs);
  const [coverHeight, setCoverHeight] = useState(0);
  // 各内容页独立记录滚动位置与紧凑头部状态。
  const [skillCompactActive, setSkillCompactActive] = useState(false);
  const [reviewCompactActive, setReviewCompactActive] = useState(false);
  const [giftCompactActive, setGiftCompactActive] = useState(false);
  const [circleCompactActive, setCircleCompactActive] = useState(false);
  const [navBgShown, setNavBgShown] = useState(false);
  const compactActive =
    activeTab === "技能"
      ? skillCompactActive
      : activeTab === "评价"
        ? reviewCompactActive
        : activeTab === "礼物墙"
          ? giftCompactActive
          : circleCompactActive;
  // 滚动偏移与「上次阈值翻转结果」放 UI 线程共享值：每帧只在工作线程比对，
  // 仅跨越阈值时才回 JS 线程 setState 一次（原先每帧经原生驱动回调 JS listener）
  const skillScrollY = useSharedValue(0);
  const reviewScrollY = useSharedValue(0);
  const giftScrollY = useSharedValue(0);
  const circleScrollY = useSharedValue(0);
  const skillCompactFlipped = useSharedValue(false);
  const reviewCompactFlipped = useSharedValue(false);
  const giftCompactFlipped = useSharedValue(false);
  const circleCompactFlipped = useSharedValue(false);
  // 紧凑头部切换阈值：列表内标签行（两侧圆角的技能/评价栏）与固定标签行对齐时立刻切换。
  // 用 1px 行程做阶跃淡入淡出，达到阈值即默认头部马上隐藏、紧凑头部马上出现，
  // 不做渐变过渡（渐变会在两头部间产生同屏叠显）。封面未布局完成前不淡入，防止闪现。
  const fadeStart = coverHeight - insets.top - NAV_BAR_CONTENT_HEIGHT;
  const handleCompactFlip = useCallback((page: ProfileTab, active: boolean) => {
    if (page === "技能") {
      setSkillCompactActive(active);
    } else if (page === "评价") {
      setReviewCompactActive(active);
    } else if (page === "礼物墙") {
      setGiftCompactActive(active);
    } else {
      setCircleCompactActive(active);
    }
    // 导航栏封面副本懒挂载：首次翻过阈值才挂载，之后常驻避免来回挂卸
    if (active) {
      setNavBgShown(true);
    }
  }, []);
  const handleSkillScroll = useAnimatedScrollHandler(
    (event) => {
      skillScrollY.value = event.contentOffset.y;
      const active = event.contentOffset.y >= fadeStart;
      if (active !== skillCompactFlipped.value) {
        skillCompactFlipped.value = active;
        runOnJS(handleCompactFlip)("技能", active);
      }
    },
    [fadeStart, handleCompactFlip, skillCompactFlipped, skillScrollY],
  );
  const handleReviewScroll = useAnimatedScrollHandler(
    (event) => {
      reviewScrollY.value = event.contentOffset.y;
      const active = event.contentOffset.y >= fadeStart;
      if (active !== reviewCompactFlipped.value) {
        reviewCompactFlipped.value = active;
        runOnJS(handleCompactFlip)("评价", active);
      }
    },
    [fadeStart, handleCompactFlip, reviewCompactFlipped, reviewScrollY],
  );
  const handleCircleScroll = useAnimatedScrollHandler(
    (event) => {
      circleScrollY.value = event.contentOffset.y;
      const active = event.contentOffset.y >= fadeStart;
      if (active !== circleCompactFlipped.value) {
        circleCompactFlipped.value = active;
        runOnJS(handleCompactFlip)("盼友圈", active);
      }
    },
    [circleCompactFlipped, circleScrollY, fadeStart, handleCompactFlip],
  );
  const handleGiftScroll = useAnimatedScrollHandler(
    (event) => {
      giftScrollY.value = event.contentOffset.y;
      const active = event.contentOffset.y >= fadeStart;
      if (active !== giftCompactFlipped.value) {
        giftCompactFlipped.value = active;
        runOnJS(handleCompactFlip)("礼物墙", active);
      }
    },
    [fadeStart, giftCompactFlipped, giftScrollY, handleCompactFlip],
  );
  // 顶部标签 ↔ pager 双向同步：点击标签 setPage，滑动结束回写标签。
  const pagerProgress = useSharedValue(initialPage);
  const onPageScroll = useEvent<{
    eventName: string;
    position: number;
    offset: number;
  }>(
    (event) => {
      "worklet";
      if (event.eventName.endsWith("onPageScroll")) {
        pagerProgress.value = event.position + event.offset;
      }
    },
    ["onPageScroll"],
  );
  const pagerRef = useRef<PagerView>(null);
  const pagerIndexRef = useRef(initialPage);
  const [pagerSelection] = useState(createPagerSelection);
  const setPagerEnabled = useCallback((enabled: boolean) => {
    pagerRef.current?.setScrollEnabled(enabled);
  }, []);
  const [swipeLock] = useState(createHorizontalSwipeLock);
  const setSwipeLocked = useCallback(
    (owner: symbol, acquire: boolean) => {
      const changed = acquire
        ? swipeLock.acquire(owner)
        : swipeLock.release(owner);
      if (changed) {
        setPagerEnabled(!acquire);
      }
    },
    [setPagerEnabled, swipeLock],
  );
  const activeTabIndex = profileTabs.indexOf(activeTab);
  useEffect(() => {
    if (pagerIndexRef.current === activeTabIndex) {
      return;
    }
    pagerIndexRef.current = activeTabIndex;
    pagerSelection.request(activeTabIndex);
    pagerRef.current?.setPage(activeTabIndex);
  }, [activeTabIndex, pagerSelection]);
  const onPageSelected = useCallback(
    (event: { nativeEvent: { position: number } }) => {
      const index = event.nativeEvent.position;
      if (!pagerSelection.select(index)) {
        return;
      }
      pagerIndexRef.current = index;
      setTab(profileTabs[index] ?? "技能");
    },
    [pagerSelection, profileTabs],
  );
  const [selectedGameId, setSelectedGameId] = useState("");
  const [orderCard, setOrderCard] = useState<ProfileSkillCard | null>(null);
  const [reorderActive, setReorderActive] = useState(false);
  const reorderHandled = useRef(false);
  const [paymentOrder, setPaymentOrder] = useState<PendingCompanionPayment | null>(null);
  const [paymentSheetVisible, setPaymentSheetVisible] = useState(false);
  const [profileActionsVisible, setProfileActionsVisible] = useState(false);
  const [blacklistPromptVisible, setBlacklistPromptVisible] = useState(false);
  const [circleDeleteTarget, setCircleDeleteTarget] = useState<{
    post: ProfileCirclePost;
    rect: { x: number; y: number; width: number; height: number };
  } | null>(null);
  const [circleDeletePost, setCircleDeletePost] =
    useState<ProfileCirclePost | null>(null);
  const [circleDeleting, setCircleDeleting] = useState(false);
  const [blacklistStatus, setBlacklistStatus] = useState({
    userId: "",
    isBlacklisted: false,
  });
  const chatCheckPendingRef = useRef(false);
  const detailQuery = useProfileDetail(routeParams, focused);
  const detail = detailQuery.data;
  const followStateQuery = useUserFollowState(
    !isMine && detail ? String(detail.userId) : undefined,
    focused,
  );
  const followMutation = useToggleUserFollow();
  const firstGameId = getFirstProfileGameId(detail?.games ?? []);
  const activeGameId = detail?.games.some(
    (game) => String(game.gameId) === selectedGameId,
  )
    ? selectedGameId
    : String(
        detail?.games.find((game) => game.gameName === route.reorderGame)
          ?.gameId ?? firstGameId,
      );

  const gameDetailQuery = useProfileGameDetail(
    routeParams && (detail?.clubId || routeParams.clubId) && activeGameId
      ? {
          clubId: String(detail?.clubId || routeParams.clubId),
          userId: routeParams.userId,
          gameId: activeGameId,
        }
      : null,
    focused,
  );
  // 评价按陪玩师整体拉取（全部游戏），不做游戏分类过滤；
  // 评价页在 pager 中与技能页相邻预挂载，不再按 tab 门控，滑过去时内容已就绪
  const reviewQuery = useProfileReviews(
    routeParams ? { companionUserId: routeParams.userId } : null,
    focused,
  );
  // 盼友圈仅在选中 tab 时拉取，避免无谓请求
  const circleQuery = useProfileCirclePosts(
    profileTabs.includes("盼友圈") &&
      activeTab === "盼友圈" &&
      routeParams &&
      blockedUserIds !== null &&
      !isProfileBlocked
      ? {
          userId: routeParams.userId,
          isMine,
          token: user?.id
            ? (useAuthStore.getState().accessToken ?? undefined)
            : undefined,
        }
      : null,
    focused,
  );
  const gameDetailLoading = gameDetailQuery.isLoading;
  const gameDetailError = gameDetailQuery.isError;
  // 切换游戏时的占位数据（keepPreviousData，内容还是上一个游戏的）：降透明度并禁用下单防误购
  const gameDetailStale = gameDetailQuery.isPlaceholderData === true;
  const refetchGameDetail = gameDetailQuery.refetch;
  const reviewLoading = reviewQuery.isLoading;
  const reviewError = reviewQuery.isError;
  const reviewItems = reviewQuery.data?.items;
  const refetchReviews = reviewQuery.refetch;
  const circlePosts = useMemo(
    () =>
      blockedUserIds === null || isProfileBlocked
        ? []
        : (circleQuery.data?.pages.flatMap((page) => page.list) ?? []),
    [circleQuery.data, blockedUserIds, isProfileBlocked],
  );
  const circleLoading =
    blockedUserIds === null || (!isProfileBlocked && circleQuery.isLoading);
  const circleError = !isProfileBlocked && circleQuery.isError;
  const circleHasMore = circleQuery.hasNextPage;
  const circleIsFetchingNextPage = circleQuery.isFetchingNextPage;
  const circleFetchNextPage = circleQuery.fetchNextPage;
  const refetchCircle = circleQuery.refetch;
  const loadMoreCircle = useCallback(() => {
    if (circleIsFetchingNextPage || !circleHasMore) {
      return;
    }
    void circleFetchNextPage();
  }, [circleIsFetchingNextPage, circleHasMore, circleFetchNextPage]);
  const circleTargetUserId = routeParams?.userId ?? String(user?.id ?? "");
  const handleCircleCardPress = useCallback(
    (post: ProfileCirclePost) => {
      router.push({
        pathname: "/circle/user-videos",
        params: {
          userId: circleTargetUserId,
          postId: post.id,
          nickname: detail?.nickname ?? "",
          avatar: detail?.headImage ?? "",
        },
      });
    },
    [circleTargetUserId, detail?.nickname, detail?.headImage],
  );
  const handleCircleCardLongPress = useCallback(
    (
      post: ProfileCirclePost,
      rect: { x: number; y: number; width: number; height: number },
    ) => {
      setCircleDeleteTarget({ post, rect });
    },
    [],
  );
  const queryClient = useQueryClient();
  const handleCircleDeleteConfirm = useCallback(async () => {
    const post = circleDeletePost;
    if (!post || circleDeleting) {
      return;
    }
    const token = useAuthStore.getState().accessToken;
    if (!token) {
      setCircleDeletePost(null);
      return;
    }
    setCircleDeleting(true);
    try {
      await deleteMyCircleVideo({ videoId: post.id, token });
      setCircleDeletePost(null);
      showToast("已删除");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile-circle"] }),
        queryClient.invalidateQueries({ queryKey: ["circle-user-videos"] }),
      ]);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "删除失败");
    } finally {
      setCircleDeleting(false);
    }
  }, [circleDeletePost, circleDeleting, queryClient]);
  const localProfile = useMemo(() => toLocalProfile(user), [user]);
  const profile = useMemo(
    () =>
      isMine && detail
        ? {
            ...detail,
            clubId: localProfile.clubId,
            clubName: localProfile.clubName,
            logoUrl: localProfile.logoUrl,
          }
        : (detail ?? localProfile),
    [detail, isMine, localProfile],
  );
  const measureCover = useCallback((height: number) => {
    setCoverHeight((prev) => (Math.abs(height - prev) > 1 ? height : prev));
  }, [setCoverHeight]);

  useEffect(() => {
    if (!focused || isMine || profile.userId <= 0) {
      return;
    }

    let active = true;
    const refreshBlacklistStatus = () => {
      void isUserBlacklisted(profile.userId)
        .then((isBlacklisted) => {
          if (active) {
            setBlacklistStatus({
              userId: String(profile.userId),
              isBlacklisted,
            });
          }
        })
        .catch(() => {
          if (active) {
            setBlacklistStatus({
              userId: String(profile.userId),
              isBlacklisted: false,
            });
          }
        });
    };

    refreshBlacklistStatus();
    const unsubscribe = subscribeBlacklist(refreshBlacklistStatus);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [focused, isMine, profile.userId]);

  const gameDetail = gameDetailQuery.data;
  const games = useMemo(() => detail?.games ?? [], [detail]);
  // 头部封面直接使用本人头像；source 引用稳定，避免列表项重建
  const coverImageSource = useMemo(
    () => (profile.headImage ? { uri: profile.headImage } : fallbackAvatar),
    [profile.headImage],
  );
  const voicePlayer = useVoicePlayer();
  const stopVoice = voicePlayer.stop;
  const toggleVoice = voicePlayer.toggle;
  const playingVoiceUrl = voicePlayer.playingUrl;

  useEffect(() => {
    if (activeTab !== "技能" || !focused) {
      stopVoice();
    }
  }, [activeTab, focused, stopVoice]);
  const openProfileRelation = useCallback(
    (type: "following" | "fans") => {
      if (profile.userId <= 0) return;
      router.push({
        pathname: "/profile-relations",
        params: {
          userId: String(profile.userId),
          type,
          ...(profile.clubId > 0
            ? { clubId: String(profile.clubId) }
            : routeParams?.clubId
              ? { clubId: routeParams.clubId }
              : {}),
        },
      });
    },
    [profile, routeParams],
  );
  const handleFollowPress = async () => {
    if (!requireLogin() || !detail || followMutation.isPending) return;
    const session = useAuthStore.getState();
    if (!session.accessToken || !session.user) return;

    // try 块里不写可选链/逻辑表达式：React Compiler 当前是 Todo，会让整个组件跳过编译优化
    const currentlyFollowed = followStateQuery.data?.followed ?? false;
    try {
      const state = await followMutation.mutateAsync({
        followUserId: String(detail.userId),
        currentlyFollowed,
        token: session.accessToken,
        viewerUserId: session.user.id,
      });
      // try/catch 块内不用三元/逻辑表达式，原因同上（React Compiler Todo）
      if (state.followed) {
        showToast("关注成功");
      } else {
        showToast("已取消关注");
      }
    } catch (error) {
      if (error instanceof Error) {
        showToast(error.message);
      } else {
        showToast("操作失败");
      }
    }
  };

  const handleChatPress = async (openGift = false) => {
    if (!requireLogin() || chatCheckPendingRef.current) {
      return;
    }
    chatCheckPendingRef.current = true;
    const blockedMessage = openGift ? "该用户已在黑名单中，无法送礼" : "该用户已在黑名单中，无法发起聊天";

    // 不用 try/finally：React Compiler 当前不支持带 finally 的 try，会让整个组件跳过编译优化
    try {
      if (await isUserBlacklisted(profile.userId)) {
        showToast(blockedMessage);
        chatCheckPendingRef.current = false;
        return;
      }

      // push 进聊天；params 带 fromProfile 标记，聊天页返回主页时用 dismissTo 弹回，避免循环套娃
      router.push({
        pathname: "/chat/[id]",
        params: createProfileChatParams({
          userId: profile.userId,
          nickname: profile.nickname,
          headImage: profile.headImage,
          clubId: profile.clubId,
        }, openGift),
      });
      chatCheckPendingRef.current = false;
    } catch {
      chatCheckPendingRef.current = false;
      showToast("黑名单状态读取失败，请稍后重试");
    }
  };
  const handleGiftPress = () => handleChatPress(true);

  const openOrder = useCallback(
    async (card: ProfileSkillCard) => {
      if (!requireLogin()) return;
      try {
        if (await isUserBlacklisted(profile.userId)) {
          showToast("该用户已在黑名单中，无法下单");
          return;
        }
        setOrderCard(card);
      } catch {
        showToast("黑名单状态读取失败，请稍后重试");
      }
    },
    [profile.userId],
  );
  useEffect(() => {
    if (!route.reorderGame || reorderHandled.current || !detail) {
      return;
    }
    const matchingGames = detail.games.filter(
      (game) => game.gameName === route.reorderGame,
    );
    if (matchingGames.length !== 1) {
      reorderHandled.current = true;
      showToast("原订单游戏已变更，请重新选择服务");
      return;
    }
    const gameId = String(matchingGames[0].gameId);
    if (activeGameId !== gameId) {
      return;
    }
    if (gameDetailQuery.isError) {
      reorderHandled.current = true;
      showToast("服务加载失败，请重新选择服务");
      return;
    }
    if (!gameDetail || String(gameDetail.gameId) !== gameId) {
      return;
    }
    const cards = gameDetail.skillCards.filter(
      (card) =>
        card.modeName === route.reorderMode &&
        card.levelName === route.reorderLevel,
    );
    const levelIds = new Set(cards.map((card) => card.gameLevelId));
    if (levelIds.size !== 1 || !route.reorderService) {
      reorderHandled.current = true;
      showToast("原订单服务已变更，请重新选择服务");
      return;
    }
    reorderHandled.current = true;
    Promise.resolve().then(() => {
      setReorderActive(true);
      openOrder(cards[0]);
    });
  }, [
    activeGameId,
    detail,
    gameDetail,
    gameDetailQuery.isError,
    openOrder,
    route.reorderGame,
    route.reorderLevel,
    route.reorderMode,
    route.reorderService,
  ]);
  const navbarBgFadeStyle = useHeaderFade(
    skillScrollY,
    reviewScrollY,
    giftScrollY,
    circleScrollY,
    pagerProgress,
    coverHeight,
    insets.top,
    false,
  );
  const compactIdentityFadeStyle = useHeaderFade(
    skillScrollY,
    reviewScrollY,
    giftScrollY,
    circleScrollY,
    pagerProgress,
    coverHeight,
    insets.top,
    false,
  );
  const navTabsFadeStyle = useHeaderFade(
    skillScrollY,
    reviewScrollY,
    giftScrollY,
    circleScrollY,
    pagerProgress,
    coverHeight,
    insets.top,
    false,
  );
  // 默认头部中的标签栏:紧凑头部淡入时反向淡出
  const listTabsInverseFadeStyle = useHeaderFade(
    skillScrollY,
    reviewScrollY,
    giftScrollY,
    circleScrollY,
    pagerProgress,
    coverHeight,
    insets.top,
    true,
  );

  // 共享头部（封面 + 标签行）的塌陷位移：取当前页滚动量并按 pager 进度插值。
  const headerTranslateStyle = useAnimatedStyle(() => {
    if (coverHeight === 0) {
      return { transform: [{ translateY: 0 }] };
    }
    const headerHeight = coverHeight + PROFILE_TABS_BAR_HEIGHT;
    const skillOffset = Math.min(Math.max(skillScrollY.value, 0), headerHeight);
    const giftOffset = Math.min(Math.max(giftScrollY.value, 0), headerHeight);
    const reviewOffset = Math.min(
      Math.max(reviewScrollY.value, 0),
      headerHeight,
    );
    const circleOffset = Math.min(
      Math.max(circleScrollY.value, 0),
      headerHeight,
    );
    const offset = interpolate(
      pagerProgress.value,
      PROFILE_PAGE_POSITIONS,
      [skillOffset, reviewOffset, giftOffset, circleOffset],
    );
    return { transform: [{ translateY: -offset }] };
  }, [circleScrollY, coverHeight, giftScrollY, pagerProgress, reviewScrollY, skillScrollY]);

  const skillItems = useMemo<ProfileListItem[]>(() => {
    if (games.length === 0) {
      return [
        {
          key: "games-empty",
          content: (
            <View style={styles.scrollBody}>
              <EmptyState message="暂无支持的游戏" />
            </View>
          ),
        },
      ];
    }

    const items: ProfileListItem[] = [
      {
        key: "game-selector",
        content: (
          <View style={styles.scrollBody}>
            <GameSelector
              games={games}
              selectedGameId={activeGameId}
              onSelect={setSelectedGameId}
            />
          </View>
        ),
      },
    ];

    if (gameDetailLoading) {
      items.push({
        key: "skills-loading",
        content: (
          <View style={styles.scrollBody}>
            <ProfileGameSkeleton />
          </View>
        ),
      });
      return items;
    }
    if (gameDetailError || !gameDetail) {
      items.push({
        key: "skills-error",
        content: (
          <View style={styles.scrollBody}>
            <InlineState
              text="游戏技能加载失败"
              actionLabel="重试"
              onAction={() => void refetchGameDetail()}
            />
          </View>
        ),
      });
      return items;
    }

    // 占位数据（上一个游戏）期间整体降透明度，让"内容与所选游戏不符"可感知
    const dimStyle = gameDetailStale ? styles.bodyDimmed : null;
    items.push(
      {
        key: "skills-summary",
        content: (
          <View style={[styles.scrollBody, dimStyle]}>
            <SkillsSummary
              detail={gameDetail}
              onToggleVoice={toggleVoice}
              playingUrl={playingVoiceUrl}
            />
          </View>
        ),
      },
      {
        key: "services-title",
        content: (
          <View style={[styles.scrollBody, dimStyle]}>
            <Text style={[styles.sectionTitle, styles.serviceTitle]}>
              大神服务
            </Text>
          </View>
        ),
      },
    );

    if (gameDetail.skillCards.length > 0) {
      items.push(
        ...gameDetail.skillCards.map((card, index) => ({
          key: `service-${card.companionServiceId}-${card.gameLevelId}`,
          content: (
            <View style={[styles.scrollBody, dimStyle]}>
              <ServiceCard
                card={card}
                iconUrl={gameDetail.iconUrl ?? null}
                gameName={gameDetail.gameName}
                first={index === 0}
                orderDisabled={gameDetailStale}
                onOrder={openOrder}
              />
            </View>
          ),
        })),
      );
    } else {
      items.push({
        key: "services-empty",
        content: (
          <View style={[styles.scrollBody, dimStyle]}>
            <EmptyState message="暂无大神服务" />
          </View>
        ),
      });
    }
    return items;
  }, [
    games,
    activeGameId,
    gameDetailLoading,
    gameDetailError,
    gameDetail,
    gameDetailStale,
    refetchGameDetail,
    toggleVoice,
    playingVoiceUrl,
    openOrder,
  ]);

  const reviewListItems = useMemo<ProfileListItem[]>(() => {
    if (reviewLoading) {
      return [
        {
          key: "reviews-loading",
          content: (
            <View style={styles.scrollBody}>
              <ProfileGameSkeleton reviews />
            </View>
          ),
        },
      ];
    }
    if (reviewError) {
      return [
        {
          key: "reviews-error",
          content: (
            <View style={styles.scrollBody}>
              <InlineState
                text="评价加载失败"
                actionLabel="重试"
                onAction={() => void refetchReviews()}
              />
            </View>
          ),
        },
      ];
    }
    const reviews = reviewItems ?? [];
    if (reviews.length === 0) {
      return [
        {
          key: "reviews-empty",
          content: (
            <View style={styles.scrollBody}>
              <EmptyState message="暂无评价" hint="完成订单后会显示评价内容" />
            </View>
          ),
        },
      ];
    }
    return reviews.map((review, index) => ({
      key: `review-${review.id}-${index}`,
      content: <ReviewCard review={review} />,
    }));
  }, [reviewLoading, reviewError, reviewItems, refetchReviews]);

  // pager 页只承载标签下方的内容；封面与标签行由共享头部呈现。
  const skillPageItems = skillItems;
  const reviewPageItems = reviewListItems;
  // 盼友圈 tab 独立 memo，结构与 skillItems/reviewListItems 对齐
  const circleItems = useMemo<ProfileListItem[]>(() => {
    if (circleLoading && circlePosts.length === 0) {
      return [
        {
          key: "circle-loading",
          content: <ProfileCircleSkeleton />,
        },
      ];
    }
    if (circleError && circlePosts.length === 0) {
      return [
        {
          key: "circle-error",
          content: (
            <View style={styles.scrollBody}>
              <InlineState
                text="盼友圈加载失败"
                actionLabel="重试"
                onAction={() => void refetchCircle()}
              />
            </View>
          ),
        },
      ];
    }
    if (circlePosts.length === 0) {
      return [
        {
          key: "circle-empty",
          content: (
            <View style={styles.scrollBody}>
              <EmptyState
                message={isProfileBlocked ? "已拉黑该用户" : "暂时没有作品哦～"}
                {...(isMine
                  ? {
                      actionLabel: "去发布",
                      onAction: () => router.push("/circle/publish"),
                    }
                  : {})}
              />
            </View>
          ),
        },
      ];
    }
    return [
      {
        key: "circle-grid",
        content: (
          <ProfileCircleGrid
            posts={circlePosts}
            isMine={isMine}
            onPress={handleCircleCardPress}
            onLongPress={isMine ? handleCircleCardLongPress : undefined}
            onEndReached={loadMoreCircle}
            hasMore={circleHasMore}
          />
        ),
      },
    ];
  }, [
    circleLoading,
    circleError,
    circlePosts,
    isProfileBlocked,
    circleHasMore,
    refetchCircle,
    loadMoreCircle,
    handleCircleCardPress,
    handleCircleCardLongPress,
    isMine,
  ]);
  const circlePageItems = circleItems;
  const profileGiftUserId = String(profile.userId);
  const giftWallItems = useMemo<ProfileListItem[]>(() => [{
    key: profileGiftUserId,
    content: <ProfileGiftWall userId={profileGiftUserId} isMine={isMine} />,
  }], [isMine, profileGiftUserId]);

  if (routeParams && (detailQuery.isLoading || (!focused && !detail))) {
    return (
      <ProfileSkeleton
        topInset={insets.top}
        bottomInset={insets.bottom}
        isMine={isMine}
      />
    );
  }

  if (routeParams && (detailQuery.isError || !detail)) {
    return (
      <ProfileErrorState
        topInset={insets.top}
        message={
          detailQuery.error instanceof Error && detailQuery.error.message
            ? detailQuery.error.message
            : "个人主页加载失败"
        }
        onRetry={detailQuery.refetch}
      />
    );
  }

  const editProfileButton = isMine ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="编辑个人资料"
      onPress={() => router.push("/edit-profile")}
      style={styles.editProfileButton}
    >
      <Text style={styles.editProfileText}>编辑个人资料</Text>
    </Pressable>
  ) : null;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      {/* 主页各页签左右滑动切换；共享头部悬浮在 pager 上方。 */}
      <HorizontalSwipePriorityContext.Provider value={setSwipeLocked}>
        <AnimatedPagerView
          ref={pagerRef}
          style={styles.scrollView}
          initialPage={initialPage}
          onPageScroll={
            onPageScroll as unknown as NonNullable<
              React.ComponentProps<typeof PagerView>["onPageScroll"]
            >
          }
          onPageScrollStateChanged={(event) => {
            if (event.nativeEvent.pageScrollState === "dragging") {
              pagerSelection.beginDrag();
            }
          }}
          onPageSelected={
            onPageSelected as unknown as NonNullable<
              React.ComponentProps<typeof PagerView>["onPageSelected"]
            >
          }
        >
          <View style={styles.pane} collapsable={false}>
            <Animated.FlatList
              style={styles.scrollView}
              data={skillPageItems}
              keyExtractor={profileKeyExtractor}
              renderItem={profileRenderItem}
              initialNumToRender={6}
              maxToRenderPerBatch={5}
              windowSize={5}
              onScroll={handleSkillScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                flexGrow: 1,
                paddingTop: coverHeight + PROFILE_TABS_BAR_HEIGHT,
                paddingBottom: 88 + insets.bottom,
              }}
            />
          </View>
          <View style={styles.pane} collapsable={false}>
            <Animated.FlatList
              style={styles.scrollView}
              data={reviewPageItems}
              keyExtractor={profileKeyExtractor}
              renderItem={profileRenderItem}
              initialNumToRender={6}
              maxToRenderPerBatch={5}
              windowSize={5}
              onScroll={handleReviewScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                flexGrow: 1,
                paddingTop: coverHeight + PROFILE_TABS_BAR_HEIGHT,
                paddingBottom: 88 + insets.bottom,
              }}
            />
          </View>
          <View style={styles.pane} collapsable={false}>
            <Animated.FlatList
              style={styles.scrollView}
              data={giftWallItems}
              keyExtractor={profileKeyExtractor}
              renderItem={profileRenderItem}
              onScroll={handleGiftScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                flexGrow: 1,
                paddingTop: coverHeight + PROFILE_TABS_BAR_HEIGHT,
                paddingBottom: 88 + insets.bottom,
              }}
            />
          </View>
          {profileTabs.includes("盼友圈") ? (
            <View style={styles.pane} collapsable={false}>
              <Animated.FlatList
                style={styles.scrollView}
                data={circlePageItems}
                keyExtractor={profileKeyExtractor}
                renderItem={profileRenderItem}
                initialNumToRender={6}
                maxToRenderPerBatch={5}
                windowSize={5}
                onScroll={handleCircleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                  flexGrow: 1,
                  paddingTop: coverHeight + PROFILE_TABS_BAR_HEIGHT,
                  paddingBottom: 88 + insets.bottom,
                }}
              />
            </View>
          ) : null}
        </AnimatedPagerView>
      </HorizontalSwipePriorityContext.Provider>
      {/* 共享头部：封面 + 技能/评价标签行，悬浮在 pager 之上；
          随当前页滚动整体上移塌陷，横滑时按 pager 进度在两页滚动量间插值 */}
      <Animated.View
        style={[styles.profileHeader, headerTranslateStyle]}
        pointerEvents="box-none"
      >
        <ProfileCover
          topInset={insets.top}
          profile={profile}
          coverImageSource={coverImageSource}
          isMine={isMine}
          isBlacklisted={
            !isMine &&
            blacklistStatus.userId === String(profile.userId) &&
            blacklistStatus.isBlacklisted
          }
          onSelectRelation={openProfileRelation}
          onMeasure={measureCover}
        />
        <View style={styles.tabsBackdrop} pointerEvents="box-none">
          <Animated.View
            pointerEvents={compactActive ? "none" : "box-none"}
            style={[styles.tabsBar, listTabsInverseFadeStyle]}
          >
            <ProfileTabs tabs={profileTabs} tab={activeTab} onSelect={setTab} />
          </Animated.View>
        </View>
      </Animated.View>
      <Animated.View
        style={[
          styles.navbarOverlay,
          styles.navbarCompact,
          { paddingTop: insets.top },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.navbarBg,
            {
              height: insets.top + NAV_BAR_CONTENT_HEIGHT + 48,
              overflow: "hidden",
            },
            navbarBgFadeStyle,
          ]}
        >
          {navBgShown ? (
            <Image
              source={coverImageSource}
              contentFit="cover"
              contentPosition="top"
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <LinearGradient
            pointerEvents="none"
            style={styles.navbarBgOverlay}
            colors={["#3B79BA00", "#3B79BA55", "#3B79BA55"]}
            locations={[0, 0.6, 1]}
          />
          <LinearGradient
            pointerEvents="none"
            style={styles.navbarBgOverlay}
            colors={["rgba(0,0,0,0.07)", "rgba(0,0,0,0.27)"]}
          />
        </Animated.View>
        <View style={styles.navbarCompactRow}>
          <Pressable
            accessibilityLabel="返回"
            hitSlop={12}
            onPress={() => router.back()}
            style={styles.navButton}
          >
            <ChevronLeft24Regular color="#fff" width={24} height={24} />
          </Pressable>
          <Animated.View
            pointerEvents="none"
            style={[styles.compactIdentity, compactIdentityFadeStyle]}
          >
            <UserAvatar userId={profile.userId} frame={profile.appearance?.avatarFrame} source={profile.headImage ? { uri: profile.headImage } : fallbackAvatar} size={32} imageStyle={styles.compactAvatar} />
            <UserNickname userId={profile.userId} numberOfLines={1} style={styles.compactName}>{profile.nickname}</UserNickname>
            {profile.prettyNo != null ? <UserPrettyNumber value={profile.prettyNo} /> : null}
          </Animated.View>
          <View style={styles.navActions}>
            {!isMine ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="更多操作"
                hitSlop={12}
                onPress={() => setProfileActionsVisible(true)}
                style={styles.navActionButton}
              >
                <MoreHorizontal24Regular color="#fff" width={24} height={24} />
              </Pressable>
            ) : null}
          </View>
        </View>
        <Animated.View
          pointerEvents={compactActive ? "box-none" : "none"}
          style={[styles.tabsBar, navTabsFadeStyle]}
        >
          <ProfileTabs tabs={profileTabs} tab={activeTab} onSelect={setTab} />
        </Animated.View>
      </Animated.View>
      <View
        style={[
          styles.actionBar,
          { paddingBottom: Math.max(insets.bottom, 12) + 12 },
        ]}
      >
        {isMine ? (
          <>
            <JoinClubEntry />
            {editProfileButton}
          </>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                followStateQuery.data?.followed ? "已关注" : "关注"
              }
              accessibilityState={{
                disabled:
                  followStateQuery.isLoading || followMutation.isPending,
                busy: followMutation.isPending,
              }}
              disabled={followStateQuery.isLoading || followMutation.isPending}
              style={styles.followButton}
              onPress={() => void handleFollowPress()}
            >
              <Text style={[styles.followText, styles.giftActionText]}>
                {followStateQuery.data?.followed ? "已关注" : "关注"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.followButton}
              onPress={() => void handleChatPress()}
            >
              <Text style={[styles.followText, styles.giftActionText]}>聊一聊</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={handleGiftPress} style={styles.chatButton}>
              <Text style={[styles.chatText, styles.giftActionText]}>送礼</Text>
            </Pressable>
          </>
        )}
      </View>
      {circleDeleteTarget ? (
        <CircleDeletePopover
          target={circleDeleteTarget}
          onClose={() => setCircleDeleteTarget(null)}
          onSelect={() => {
            setCircleDeletePost(circleDeleteTarget.post);
            setCircleDeleteTarget(null);
          }}
        />
      ) : null}
      <AppPrompt
        visible={circleDeletePost !== null}
        title="删除视频"
        message="删除后将不展示这条视频，确定删除吗？"
        cancelText="取消"
        confirmText="确定"
        onCancel={() => setCircleDeletePost(null)}
        onConfirm={() => {
          void handleCircleDeleteConfirm();
        }}
      />
      {!isMine ? (
        <ProfileActionsSheet
          visible={profileActionsVisible}
          bottomInset={insets.bottom}
          isBlacklisted={
            !isMine &&
            blacklistStatus.userId === String(profile.userId) &&
            blacklistStatus.isBlacklisted
          }
          onClose={() => setProfileActionsVisible(false)}
          onReportRequest={() =>
            router.push({
              pathname: "/report",
              params: {
                userId: String(profile.userId),
                nickname: profile.nickname,
              },
            })
          }
          onBlockRequest={() => {
            const currentlyBlacklisted =
              blacklistStatus.userId === String(profile.userId) &&
              blacklistStatus.isBlacklisted;
            if (currentlyBlacklisted) {
              removeFromBlacklist(
                String(profile.userId),
                useAuthStore.getState().accessToken ?? "",
              )
                .then(() => {
                  showToast("已取消拉黑");
                })
                .catch((error: unknown) => {
                  showToast(
                    error instanceof Error ? error.message : "操作失败",
                  );
                });
            } else {
              setBlacklistPromptVisible(true);
            }
          }}
        />
      ) : null}
      <AppPrompt
        visible={blacklistPromptVisible}
        title="拉黑提示"
        message="拉黑后，您将无法收到对方的私信，且相互无法进行下单操作"
        cancelText="取消"
        confirmText="确认"
        onCancel={() => setBlacklistPromptVisible(false)}
        onConfirm={() => {
          setBlacklistPromptVisible(false);
          addToBlacklist(
            {
              userId: String(profile.userId),
              nickname: profile.nickname,
              headImage: profile.headImage,
              clubName: profile.clubName,
              clubId: String(profile.clubId),
            },
            useAuthStore.getState().accessToken ?? "",
          )
            .then(() => {
              showToast("加入黑名单成功");
            })
            .catch((error: unknown) => {
              showToast(error instanceof Error ? error.message : "操作失败");
            });
        }}
      />
      {/* gameDetailStale 时 gameDetail 可能切到新游戏而 orderCard 还是旧游戏的，关门防混合上下文下单 */}
      {orderCard && gameDetail && !gameDetailStale ? (
        <CompanionOrderSheet
          card={orderCard}
          profile={profile}
          gameName={gameDetail.gameName}
          context={{
            serviceUserId: profile.userId,
            clubId: profile.clubId,
            gameId: gameDetail.gameId,
            gameLevelId: orderCard.gameLevelId,
            gameModeName: orderCard.modeName,
            gameLevelName: orderCard.levelName,
            buyerUserId: Number(user?.id) || 0,
          }}
          token={accessToken}
          initialServiceName={reorderActive ? route.reorderService : undefined}
          initialQuantity={
            reorderActive ? Number(route.reorderQuantity) : undefined
          }
          onClose={() => {
            setOrderCard(null);
            setReorderActive(false);
          }}
          onRealNameVerificationRequired={() =>
            router.push("/account-settings")
          }
          onOrderCreated={(order) => {
            setOrderCard(null);
            setReorderActive(false);
            setPaymentOrder(order);
            setPaymentSheetVisible(true);
          }}
        />
      ) : null}
      {paymentOrder ? (
        <StarPaymentSheet
          order={paymentOrder}
          visible={paymentSheetVisible}
          token={accessToken}
          onClose={() => {
            const orderId = paymentOrder.orderId;
            setPaymentSheetVisible(false);
            setPaymentOrder(null);
            invalidateOrderQueries(orderId);
          }}
          onPaid={() => {
            const paidOrderId = paymentOrder.orderId;
            const companionUserId = String(profile.userId);
            const chatParams = createProfileChatParams({
              userId: profile.userId,
              nickname: profile.nickname,
              headImage: profile.headImage,
              clubId: profile.clubId,
            });
            const accessToken = useAuthStore.getState().accessToken;
            setPaymentSheetVisible(false);
            setPaymentOrder(null);
            void invalidateOrderQueries(paidOrderId);
            void afterOrderPaidOpenChat({
              companionUserIds: [companionUserId],
              token: accessToken,
              chat: {
                id: chatParams.id,
                title: chatParams.title,
                avatar: chatParams.avatar || undefined,
                clubId: chatParams.clubId,
                fromProfile: chatParams.fromProfile,
              },
            });
          }}
        />
      ) : null}
    </View>
  );
}

// 头部标签栏独立组件：滚动阈值切换等无关重渲染时保持元素引用稳定
const ProfileTabs = memo(function ProfileTabs({
  tabs,
  tab,
  onSelect,
}: {
  tabs: readonly ProfileTab[];
  tab: ProfileTab;
  onSelect: (tab: ProfileTab) => void;
}) {
  return (
    <View style={styles.tabs}>
      {tabs.map((item) => (
        <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === item }}
          onPress={() => onSelect(item)}
          style={styles.tabButton}
        >
          <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>
            {item}
          </Text>
          {tab === item ? <View style={styles.tabIndicator} /> : null}
        </Pressable>
      ))}
    </View>
  );
});

// 头部封面独立组件：列表项内容引用稳定，滚动期不被父组件重渲染波及
const ProfileCover = memo(function ProfileCover({
  topInset,
  profile,
  coverImageSource,
  isMine,
  isBlacklisted,
  onSelectRelation,
  onMeasure,
}: {
  topInset: number;
  profile: ProfileDetail;
  coverImageSource: ComponentProps<typeof Image>["source"];
  isMine: boolean;
  isBlacklisted: boolean;
  onSelectRelation: (type: "following" | "fans") => void;
  onMeasure: (height: number) => void;
}) {
  const [introExpanded, setIntroExpanded] = useState(false);
  const [introOverflows, setIntroOverflows] = useState(false);
  return (
    <View
      style={[
        styles.cover,
        {
          paddingTop:
            topInset + NAV_BAR_CONTENT_HEIGHT + PROFILE_IDENTITY_TOP_GAP,
        },
      ]}
      onLayout={(event) => onMeasure(event.nativeEvent.layout.height)}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image
          source={coverImageSource}
          contentFit="cover"
          contentPosition="top"
          style={StyleSheet.absoluteFill}
        />
      </View>
      <LinearGradient
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        colors={["#3B79BA00", "#3B79BA", "#3B79BA"]}
        locations={[0, 0.6, 1]}
      />
      <LinearGradient
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        colors={["rgba(0,0,0,0.2)", "rgba(0,0,0,0.8)"]}
      />
      <ProfileIdentity profile={profile} isBlacklisted={isBlacklisted} />
      <View style={styles.headerStats}>
        <Pressable
          accessibilityRole={isMine ? "button" : "text"}
          accessibilityLabel={`关注列表，${profile.followCount}人`}
          disabled={!isMine}
          onPress={() => onSelectRelation("following")}
          style={styles.headerStat}
        >
          <Text style={styles.headerStatValue}>{profile.followCount}</Text>
          <Text style={styles.headerStatLabel}>关注</Text>
        </Pressable>
        <Pressable
          accessibilityRole={isMine ? "button" : "text"}
          accessibilityLabel={`粉丝列表，${profile.fansCount}人`}
          disabled={!isMine}
          onPress={() => onSelectRelation("fans")}
          style={styles.headerStat}
        >
          <Text style={styles.headerStatValue}>{profile.fansCount}</Text>
          <Text style={styles.headerStatLabel}>粉丝</Text>
        </Pressable>
      </View>
      <View style={styles.introBlock}>
        <Text
          numberOfLines={introExpanded ? undefined : 2}
          ellipsizeMode="tail"
          style={styles.headerIntro}
          onTextLayout={(event) => {
            // 收起态下可见行数达到 2 行说明被截断，此时才展示展开/收起按钮
            if (introExpanded) return;
            const overflows = event.nativeEvent.lines.length >= 2;
            setIntroOverflows((prev) =>
              prev === overflows ? prev : overflows,
            );
          }}
        >
          {profile.signature || "暂无个人简介"}
        </Text>
        {profile.signature && (introExpanded || introOverflows) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={introExpanded ? "收起简介" : "展开简介"}
            hitSlop={6}
            onPress={() => setIntroExpanded((prev) => !prev)}
            style={styles.introToggle}
          >
            <Image
              source={arrowDownIcon}
              style={[
                styles.introToggleIcon,
                introExpanded && styles.introToggleIconUp,
              ]}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

function ProfileIdentity({
  profile,
  isBlacklisted,
}: {
  profile: ProfileDetail;
  isBlacklisted: boolean;
}) {
  const route = useLocalSearchParams<{
    fromClubId?: string | string[];
    fromSearch?: string | string[];
  }>();
  const fromClubId =
    typeof route.fromClubId === "string" ? route.fromClubId : undefined;
  const fromSearch = route.fromSearch === "1";
  const status = getStatus(profile.onlineStatus, profile.gameStatus);
  const age = profile.birth ? calculateAge(profile.birth) : "";
  const avatarPreviewParams = createProfileAvatarPreviewParams(
    profile.headImage,
  );
  const avatarImage = (
    <UserAvatar userId={profile.userId} frame={profile.appearance?.avatarFrame} source={profile.headImage ? { uri: profile.headImage } : fallbackAvatar} size={72} imageStyle={styles.avatar} />
  );

  return (
    <View style={styles.identity}>
      {avatarPreviewParams ? (
        <Pressable
          accessibilityLabel="预览头像"
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: "/image-preview",
              params: avatarPreviewParams,
            })
          }
          style={styles.avatarButton}
        >
          {avatarImage}
        </Pressable>
      ) : (
        avatarImage
      )}
      <View style={styles.identityCopy}>
        <View style={styles.nameRow}>
          <UserNickname userId={profile.userId} numberOfLines={1} style={styles.name}>{profile.nickname}</UserNickname>
          {profile.prettyNo != null ? <UserPrettyNumber value={profile.prettyNo} /> : null}

          {profile.sex === 1 || profile.sex === 2 ? (
            <View style={styles.headerPill}>
              <Image
                source={profile.sex === 1 ? maleIcon : femaleIcon}
                style={[
                  styles.gender,
                  { tintColor: profile.sex === 1 ? "#3DA5FF" : "#FF42A1" },
                ]}
              />
              {age ? (
                <Text
                  allowFontScaling={false}
                  style={profile.sex === 2 ? styles.femaleAge : styles.male}
                >
                  {age}
                </Text>
              ) : null}
            </View>
          ) : null}
          {status ? (
            <View style={styles.headerPill}>
              <Image
                source={
                  status.label === "游戏中" ? playingStatusIcon : idleStatusIcon
                }
                style={[styles.onlineIcon, { tintColor: status.color }]}
              />
              <Text style={[styles.onlineText, { color: status.color }]}>
                {status.label}
              </Text>
            </View>
          ) : null}
        </View>
        <SessionUserBadges userId={profile.userId} badges={profile.appearance?.badges} />
        <View style={styles.idClubRow}>
          {profile.tagName ? (
            <View
              accessibilityLabel={`大神标签：${profile.tagName}`}
              style={[
                styles.companionTag,
                { backgroundColor: profile.tagColor || "#C0C4CC" },
              ]}
            >
              <Text style={styles.companionTagText}>{profile.tagName}</Text>
            </View>
          ) : null}
          {profile.clubId > 0 ? (
            <Pressable
              style={styles.clubLine}
              onPress={() => {
                // 来源就是这家俱乐部主页时直接出栈回退，俱乐部/个人主页来回点不再无限堆栈
                if (fromClubId && fromClubId === String(profile.clubId)) {
                  router.back();
                  return;
                }
                router.push({
                  pathname: "/club/[id]",
                  // fromUserId 标记来源个人主页，俱乐部页点回该成员时直接出栈，避免套娃
                  params: {
                    id: String(profile.clubId),
                    fromUserId: String(profile.userId),
                    ...(fromSearch ? { fromSearch: "1" } : {}),
                  },
                });
              }}
            >
              <Image source={clubIcon} style={styles.clubIcon} />
              <Text numberOfLines={1} style={styles.clubName}>
                {profile.clubName || "俱乐部"}
              </Text>
            </Pressable>
          ) : null}
          {profile.userId ? (
            profile.prettyNo == null ? <Text style={styles.idRow}>ID：{profile.userId}</Text> : null
          ) : null}
          {isBlacklisted ? (
            <View accessibilityLabel="已加入黑名单" style={styles.blacklistTag}>
              <Text style={styles.blacklistTagText}>已加入黑名单</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const profileGameKey = (game: ProfileGame) => String(game.gameId);

/** 技能 tab 的游戏行：横向虚拟化，游戏数量增长后只渲染窗口内的标签 */
const GameSelector = memo(function GameSelector({
  games,
  selectedGameId,
  onSelect,
}: {
  games: ProfileGame[];
  selectedGameId: string;
  onSelect: (gameId: string) => void;
}) {
  // 游戏行横滑期间锁定外层 pager，避免滑到行边缘时误切技能/评价
  const swipePriority = useHorizontalSwipePriority();
  const renderItem = useCallback(
    ({ item }: { item: ProfileGame }) => (
      <ProfileGameTag
        gameId={String(item.gameId)}
        gameName={item.gameName}
        iconUrl={item.iconUrl ?? null}
        active={String(item.gameId) === selectedGameId}
        onSelect={onSelect}
      />
    ),
    [onSelect, selectedGameId],
  );
  return (
    <FlatList
      horizontal
      {...swipePriority}
      data={games}
      keyExtractor={profileGameKey}
      renderItem={renderItem}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.gameTags}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={5}
    />
  );
});

const ProfileGameTag = memo(function ProfileGameTag({
  gameId,
  gameName,
  iconUrl,
  active,
  onSelect,
}: {
  gameId: string;
  gameName: string;
  iconUrl: string | null;
  active: boolean;
  onSelect: (gameId: string) => void;
}) {
  return (
    <Pressable
      onPress={() => onSelect(gameId)}
      style={[styles.gameTag, active && styles.gameTagActive]}
    >
      {iconUrl ? (
        <CachedImage source={{ uri: iconUrl }} style={styles.gameTagIcon} />
      ) : null}
      <Text style={[styles.gameText, active && styles.gameTextActive]}>
        {gameName}
      </Text>
    </Pressable>
  );
});

function SkillsSummary({
  detail,
  onToggleVoice,
  playingUrl,
}: {
  detail: ProfileGameDetail;
  onToggleVoice: (voiceUrl: string) => void;
  playingUrl: string | null;
}) {
  return (
    <>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>能力介绍</Text>
        {detail.voiceUrl ? (
          <VoicePlayButton
            duration={detail.voiceDurationSeconds}
            inline
            onToggleVoice={onToggleVoice}
            playingUrl={playingUrl}
            url={detail.voiceUrl}
          />
        ) : null}
      </View>
      <Text style={styles.description}>
        {detail.skillIntro || "暂无能力介绍"}
      </Text>
      <ImageGallery images={detail.images.map((image) => image.imageUrl)} />
    </>
  );
}

function ImageGallery({ images }: { images: string[] }) {
  // 无图时保留插画空态，但压缩上方留白，避免大块空白把服务模式挤远
  if (images.length === 0) {
    return <EmptyState message="暂无技能图片" style={styles.galleryEmpty} />;
  }
  const visibleImages = images.slice(0, 5);

  return (
    <View style={styles.gallery}>
      {visibleImages.map((image, index) => (
        <Pressable
          key={`${image}-${index}`}
          accessibilityLabel={`预览技能图片 ${index + 1}`}
          onPress={() =>
            router.push({
              pathname: "/image-preview",
              params: createImagePreviewParams(images, index),
            })
          }
          style={styles.galleryItem}
        >
          <CachedImage
            source={{ uri: image }}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
          />
          {index === 4 && images.length > 5 ? (
            <View style={styles.moreOverlay}>
              <Text style={styles.moreText}>+{images.length - 5}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const ServiceCard = memo(function ServiceCard({
  card,
  iconUrl,
  gameName,
  first,
  orderDisabled,
  onOrder,
}: {
  card: ProfileSkillCard;
  iconUrl: string | null;
  gameName: string;
  first: boolean;
  orderDisabled: boolean;
  onOrder: (card: ProfileSkillCard) => void;
}) {
  return (
    <View style={[styles.serviceCard, first ? styles.serviceCardFirst : null]}>
      <View style={styles.serviceCopy}>
        <View style={styles.serviceRow}>
          {iconUrl ? (
            <CachedImage source={{ uri: iconUrl }} style={styles.gameLogo} />
          ) : (
            <Image source={gameFallbackIcon} style={styles.gameLogo} />
          )}
          <View style={styles.serviceInfo}>
            <Text numberOfLines={1} style={styles.serviceGameTitle}>
              {gameName}
            </Text>
            <Text numberOfLines={1} style={styles.serviceName}>
              {card.modeName}-{card.levelName}
            </Text>
            <View style={styles.serviceMeta}>
              <Text style={styles.price}>{card.price}</Text>
              <Text style={styles.gameUnit}>钻石</Text>
              <Text numberOfLines={1} style={styles.metaText}>
                销量 {card.orderCount}
              </Text>
              {card.goodRate !== null && card.goodRate !== undefined ? (
                <Text numberOfLines={1} style={styles.metaText}>
                  {card.goodRate}%好评
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      </View>
      <Pressable
        style={styles.orderButton}
        disabled={orderDisabled}
        onPress={() => onOrder(card)}
      >
        <Text style={styles.orderText}>下单</Text>
      </Pressable>
    </View>
  );
});

const ReviewCard = memo(function ReviewCard({
  review,
}: {
  review: ProfileReview;
}) {
  return (
    <View style={styles.reviewCard}>
      <ReviewUserAvatar frame={review.buyerAppearance?.avatarFrame} source={review.buyerAvatar ? { uri: review.buyerAvatar } : fallbackAvatar} size={32} imageStyle={styles.reviewAvatar} />
      <View style={styles.reviewBody}>
        <View style={styles.reviewTopLine}>
          <View style={styles.reviewerIdentity}>
            <UserNickname effectCode={review.buyerNicknameEffectCode ?? null} numberOfLines={1} style={styles.reviewer}>{review.buyerNickname}</UserNickname>
            <UserBadges badges={review.buyerAppearance?.badges} />
          </View>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((star) =>
              star <= review.rating ? (
                <Star16Filled
                  key={star}
                  color="#FF943D"
                  width={12}
                  height={12}
                />
              ) : (
                <Star16Regular
                  key={star}
                  color="#EBEBEB"
                  width={12}
                  height={12}
                />
              ),
            )}
          </View>
        </View>
        <Text numberOfLines={2} style={styles.reviewText}>
          {review.content || "未填写评价内容"}
        </Text>
        {review.imageUrls.length > 0 ? (
          <View style={styles.reviewImages}>
            {review.imageUrls.map((image, index) => (
              <Pressable
                key={`${image}-${index}`}
                accessibilityLabel={`预览评价图片 ${index + 1}`}
                onPress={() =>
                  router.push({
                    pathname: "/image-preview",
                    params: createImagePreviewParams(review.imageUrls, index),
                  })
                }
                style={styles.reviewImage}
              >
                <CachedImage
                  source={{ uri: image }}
                  contentFit="cover"
                  style={StyleSheet.absoluteFill}
                />
              </Pressable>
            ))}
          </View>
        ) : null}
        <Text style={styles.reviewDate}>
          {formatReviewDate(review.evaluatedTime)}
        </Text>
      </View>
    </View>
  );
});

function ProfileErrorState({
  topInset,
  message,
  onRetry,
}: {
  topInset: number;
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.state}>
      <View style={[styles.errorNavbar, { paddingTop: topInset + 12 }]}>
        <Pressable
          accessibilityLabel="返回"
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => router.back()}
          style={styles.navButton}
        >
          <Image source={backIcon} style={styles.errorBackIcon} />
        </Pressable>
      </View>
      <View style={styles.errorBody}>
        <Text style={styles.stateText}>{message}</Text>
        <Pressable accessibilityRole="button" onPress={onRetry}>
          <Text style={styles.retryText}>重试</Text>
        </Pressable>
      </View>
    </View>
  );
}

function InlineState({
  text,
  actionLabel,
  onAction,
}: {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.inlineState}>
      <Text style={styles.stateText}>{text}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction}>
          <Text style={styles.retryText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function toLocalProfile(
  user: ReturnType<typeof useAuthStore.getState>["user"],
): ProfileDetail {
  return {
    userId: Number(user?.id) || 0,
    prettyNo: user?.prettyNo,
    nickname: user?.nickname || "登录 / 注册",
    signature: user?.signature || "",
    headImage: user?.headImage,
    sex: user?.gender,
    birth: user?.birth,
    followCount: 0,
    fansCount: 0,
    clubId: user?.clubInfo?.id ?? 0,
    clubName: user?.clubInfo?.clubName || "暂无俱乐部",
    orderCount: 0,
    onlineStatus: 0,
    gameStatus: 0,
    tagName: "",
    tagColor: "",
    games: [],
  };
}

// 状态口径与 Web getCompanionStatus 对齐：必须先确认在线，
// 离线时残留的 gameStatus=1 不能覆盖成「游戏中」。
function getStatus(onlineStatus: number, gameStatus: number) {
  if (onlineStatus !== 1) {
    return null;
  }
  if (gameStatus === 1) {
    return { label: "游戏中", color: "#F5821D" };
  }
  return { label: "空闲中", color: "#14A357" };
}

function formatReviewDate(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace("T", " ").slice(0, 16);
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 封面宽高比夹在设计稿两种比例之间（4:3 ≈ 0.6，3:4 ≈ 1.333）。 */
const MIN_COVER_ASPECT = 0.6;
const MAX_COVER_ASPECT = 4 / 3;
const DEFAULT_COVER_ASPECT = 4 / 3;
const CIRCLE_GRID_GAP = 8;
const CIRCLE_GRID_PADDING = 8;
const CIRCLE_CARD_WIDTH =
  (Dimensions.get("window").width - CIRCLE_GRID_PADDING * 2 - CIRCLE_GRID_GAP) /
  2;
const CIRCLE_DELETE_POPOVER_WIDTH = 96;
const CIRCLE_DELETE_POPOVER_HEIGHT = 44;

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) {
    return "";
  }
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** 审核状态标签配色 */
function getStatusBadge(status: string): { label: string; bg: string } | null {
  if (status === "REVIEWING") {
    return { label: "审核中", bg: "rgba(0, 0, 0, 0.7)" };
  }
  if (status === "REJECTED") {
    return { label: "审核不通过", bg: "rgba(0, 0, 0, 0.7)" };
  }
  return null;
}

/** 长按卡片弹出的删除气泡（含指向卡片的小三角），点击空白处关闭。 */
function CircleDeletePopover({
  target,
  onClose,
  onSelect,
}: {
  target: {
    post: ProfileCirclePost;
    rect: { x: number; y: number; width: number; height: number };
  };
  onClose: () => void;
  onSelect: () => void;
}) {
  const windowWidth = Dimensions.get("window").width;
  const centerX = target.rect.x + target.rect.width / 2;
  const left = Math.min(
    Math.max(centerX - CIRCLE_DELETE_POPOVER_WIDTH / 2, 8),
    windowWidth - CIRCLE_DELETE_POPOVER_WIDTH - 8,
  );
  // 卡片离顶部太近（被导航栏遮挡）时气泡改放卡片下方，三角朝上
  const above = target.rect.y - CIRCLE_DELETE_POPOVER_HEIGHT - 4 > 64;
  const top = above
    ? target.rect.y - CIRCLE_DELETE_POPOVER_HEIGHT - 4
    : target.rect.y + target.rect.height + 4;

  return (
    <Pressable
      accessibilityLabel="关闭删除菜单"
      style={circleStyles.deleteOverlay}
      onPress={onClose}
    >
      <View style={[circleStyles.deletePopover, { left, top }]}>
        {above ? null : <View style={circleStyles.deleteTriangleUp} />}
        <Pressable
          accessibilityRole="menuitem"
          accessibilityLabel="删除视频"
          style={circleStyles.deleteMenuItem}
          onPress={onSelect}
        >
          <Text style={circleStyles.deleteMenuText}>删除</Text>
        </Pressable>
        {above ? <View style={circleStyles.deleteTriangleDown} /> : null}
      </View>
    </Pressable>
  );
}

/** 个人主页盼友圈双列瀑布流卡片 */
const ProfileCircleCard = memo(function ProfileCircleCard({
  post,
  isMine,
  onPress,
  onLongPress,
}: {
  post: ProfileCirclePost;
  isMine: boolean;
  onPress: (post: ProfileCirclePost) => void;
  onLongPress?: (
    post: ProfileCirclePost,
    rect: { x: number; y: number; width: number; height: number },
  ) => void;
}) {
  const [coverAspect, setCoverAspect] = useState(DEFAULT_COVER_ASPECT);
  const duration = formatDuration(post.likeCount > 0 ? undefined : undefined);
  const statusBadge = isMine ? getStatusBadge(post.status) : null;
  const cardRef = useRef<View>(null);
  const handleLongPress = useCallback(() => {
    if (!onLongPress) {
      return;
    }
    cardRef.current?.measureInWindow((x, y, width, height) => {
      onLongPress(post, { x, y, width, height });
    });
  }, [onLongPress, post]);

  return (
    <Pressable
      ref={cardRef}
      accessibilityRole="button"
      onLongPress={onLongPress ? handleLongPress : undefined}
      onPress={() => {
        onPress(post);
      }}
      style={circleStyles.card}
    >
      <View style={circleStyles.coverWrap}>
        <Image
          source={post.cover}
          style={[circleStyles.cover, { aspectRatio: coverAspect }]}
          contentFit="cover"
          onLoad={(event) => {
            const source = event.source as { width?: number; height?: number };
            if (!source.width || !source.height) {
              return;
            }
            const aspect = source.width / source.height;
            const next = Math.min(
              Math.max(aspect, MIN_COVER_ASPECT),
              MAX_COVER_ASPECT,
            );
            if (Math.abs(next - coverAspect) > 0.01) {
              setCoverAspect(next);
            }
          }}
        />
        {statusBadge ? (
          <View
            style={[
              circleStyles.statusBadge,
              { backgroundColor: statusBadge.bg },
            ]}
          >
            <Text style={circleStyles.statusText}>{statusBadge.label}</Text>
          </View>
        ) : null}
        {duration ? (
          <View style={circleStyles.durationBadge}>
            <Text style={circleStyles.durationText}>{duration}</Text>
          </View>
        ) : null}
      </View>
      <View style={circleStyles.body}>
        <Text style={circleStyles.title} numberOfLines={2}>
          {post.title || post.content}
        </Text>
        <View style={circleStyles.metaRow}>
          <View style={circleStyles.likeRow}>
            <CircleCommentHeartIcon
              filled={post.liked}
              color={post.liked ? "#FE1F4C" : "#656566"}
            />
            <Text style={circleStyles.likeCount}>
              {formatCircleCount(post.likeCount)}
            </Text>
          </View>
          <Text style={circleStyles.publishTime}>{post.publishedAt}</Text>
        </View>
      </View>
    </Pressable>
  );
});

/** 个人主页盼友圈双列瀑布流 */
function ProfileCircleGrid({
  posts,
  isMine,
  onPress,
  onLongPress,
  onEndReached,
  hasMore,
}: {
  posts: ProfileCirclePost[];
  isMine: boolean;
  onPress: (post: ProfileCirclePost) => void;
  onLongPress?: (
    post: ProfileCirclePost,
    rect: { x: number; y: number; width: number; height: number },
  ) => void;
  onEndReached: () => void;
  hasMore: boolean;
}) {
  const leftColumn: ProfileCirclePost[] = [];
  const rightColumn: ProfileCirclePost[] = [];
  posts.forEach((post, index) => {
    if (index % 2 === 0) {
      leftColumn.push(post);
    } else {
      rightColumn.push(post);
    }
  });

  return (
    <View style={circleStyles.grid}>
      <View style={circleStyles.column}>
        {leftColumn.map((post) => (
          <ProfileCircleCard
            key={post.id}
            post={post}
            isMine={isMine}
            onPress={onPress}
            onLongPress={onLongPress}
          />
        ))}
      </View>
      <View style={circleStyles.column}>
        {rightColumn.map((post) => (
          <ProfileCircleCard
            key={post.id}
            post={post}
            isMine={isMine}
            onPress={onPress}
            onLongPress={onLongPress}
          />
        ))}
      </View>
      {hasMore ? (
        <View style={circleStyles.loadMore}>
          <Text style={circleStyles.loadMoreText}>加载中...</Text>
        </View>
      ) : null}
    </View>
  );
}

const circleStyles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    paddingHorizontal: CIRCLE_GRID_PADDING,
    gap: CIRCLE_GRID_GAP,
  },
  column: {
    flex: 1,
    gap: CIRCLE_GRID_GAP,
  },
  card: {
    width: CIRCLE_CARD_WIDTH,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  coverWrap: {
    position: "relative",
  },
  cover: {
    width: "100%",
    backgroundColor: "#F0F1F2",
  },
  statusBadge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 4,
    alignItems: "center",
  },
  statusText: {
    fontFamily: SYSTEM_FONT,
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
    textAlign: "center",
  },
  durationBadge: {
    position: "absolute",
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 27,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  durationText: {
    fontFamily: SYSTEM_FONT,
    color: "#FFFFFF",
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "400",
  },
  body: {
    padding: 8,
    gap: 8,
  },
  title: {
    fontFamily: SYSTEM_FONT,
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  likeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  likeCount: {
    fontFamily: SYSTEM_FONT,
    color: "#656566",
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "400",
  },
  publishTime: {
    fontFamily: SYSTEM_FONT,
    color: "#979799",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "400",
  },
  loadMore: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 12,
    alignItems: "center",
  },
  loadMoreText: {
    fontFamily: SYSTEM_FONT,
    color: "#979799",
    fontSize: 12,
  },
  deleteOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
  },
  deletePopover: {
    position: "absolute",
    width: CIRCLE_DELETE_POPOVER_WIDTH,
    padding: 4,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  deleteMenuItem: {
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteMenuText: {
    fontFamily: SYSTEM_FONT,
    color: "#0A0A0A",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
  },
  deleteTriangleDown: {
    alignSelf: "center",
    marginBottom: -4,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#FFFFFF",
  },
  deleteTriangleUp: {
    alignSelf: "center",
    marginTop: -4,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: "#FFFFFF",
  },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "#fff",
  },
  errorNavbar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    alignItems: "flex-start",
  },
  errorBody: {
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  errorBackIcon: { width: 24, height: 24, tintColor: "#0D0D0F" },
  stateText: {
    color: "#999",
    fontSize: 14,
    textAlign: "center",
    padding: 24,
  },
  retryText: { color: "#FE1F4C", fontSize: 14 },
  cover: {
    overflow: "hidden",
    backgroundColor: "#617181",
    justifyContent: "flex-end",
    // 头像位于安全区和导航栏下方，与俱乐部主页保持 12 的间距。
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  headerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    height: 18,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.15)",
  },
  headerStats: {
    flexDirection: "row",
    gap: 16,
    marginTop: 12,
  },
  headerStat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  headerStatValue: {
    color: "#FFF",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
  },
  headerStatLabel: {
    color: "#FFF",
    fontSize: 12,
    lineHeight: 22,
  },
  headerIntro: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11,
    lineHeight: 16,
    textAlign: "left",
  },
  introBlock: {
    position: "relative",
    paddingRight: 30,
    marginTop: 12,
  },
  introToggle: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 20,
    height: 16,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  introToggleIcon: {
    width: 20,
    height: 16,
  },
  introToggleIconUp: {
    transform: [{ rotate: "180deg" }],
  },
  navbarOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  navbarCompact: {
    flexDirection: "column",
    overflow: "hidden",
  },
  starsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  navbarCompactRow: {
    flexDirection: "row",
    alignItems: "center",
    height: NAV_BAR_CONTENT_HEIGHT,
    paddingHorizontal: 12,
    gap: 8,
  },
  navbarBg: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    overflow: "hidden",
    // 与默认封面底色一致：背景图未就绪或带透明通道时也不透出下方滚动内容
    backgroundColor: "#617181",
  },
  navbarBgOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  compactIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  compactAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  compactName: {
    flexShrink: 1,
    color: "#FFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
  scrollView: { flex: 1, backgroundColor: "#fff" },
  // 技能/评价 pager：每页一张与页面等高的独立滚动列表
  pane: { flex: 1 },
  // 共享头部（封面 + 技能/评价标签行）：悬浮在 pager 之上，随当前页滚动整体上移塌陷
  profileHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  coverShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(24,35,47,0.52)",
  },
  navButton: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  navActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  navActionButton: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.6)",
  },
  avatarButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: "visible",
  },
  identityCopy: { flex: 1, minWidth: 0, gap: 6 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: {
    flexShrink: 1,
    color: "#fff",
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "600",
  },
  blacklistTag: {
    flexShrink: 0,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.4)",
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  blacklistTagText: {
    color: "#FFFFFF",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "500",
  },
  gender: { width: 12, height: 12 },
  male: {
    flexShrink: 0,
    fontSize: 12,
    lineHeight: 18,
    color: "#3DA5FF",
    fontWeight: 500,
    includeFontPadding: false,
  },
  femaleAge: {
    flexShrink: 0,
    color: "#FF42A1",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: 500,
    includeFontPadding: false,
  },
  online: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    minHeight: 18,
    maxHeight: 18,
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  onlineIcon: { width: 12, height: 12 },
  onlineText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "500",
    includeFontPadding: false,
  },
  idClubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  // 大神标签：与陪玩卡片标签保持一致的尺寸与排版
  companionTag: {
    borderRadius: 2,
    paddingHorizontal: 2,
    height: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  companionTagText: {
    color: "#FFF",
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "500",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  idRow: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 12,
    lineHeight: 18,
  },
  clubLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
  },
  clubIcon: { width: 14, height: 14 },
  clubName: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 12,
    lineHeight: 18,
    flexShrink: 1,
  },
  scrollIntro: {
    marginTop: -1,
    paddingHorizontal: 16,
    backgroundColor: "#fff",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    paddingTop: 16,
  },
  tabsBar: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: 16,
    gap: 24,
    backgroundColor: "#FFF",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  tabsBackdrop: {
    backgroundColor: "#141C28",
  },
  tabsBarInCover: {
    marginTop: 12,
  },
  stickyTabs: {
    paddingHorizontal: 16,
    backgroundColor: "#fff",
  },
  scrollBody: {
    paddingHorizontal: 16,
    backgroundColor: "#fff",
  },
  // 切游戏占位数据期间的技能区降透明度
  bodyDimmed: {
    opacity: 0.45,
  },
  editProfileButton: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    backgroundColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
    borderColor: "#E9E9EB",
    borderWidth: 1,
  },
  editProfileText: {
    color: "#0D0D0F",
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
  },
  stats: { flexDirection: "row", gap: 16 },
  stat: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  statValue: {
    color: "#111",
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "700",
  },
  statLabel: { color: "#999", fontSize: 14 },
  signature: {
    marginTop: 12,
    color: "#161616",
    fontSize: 14,
    lineHeight: 21,
  },
  tabs: { flexDirection: "row", gap: 28, height: 48, alignItems: "center" },
  tabButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minWidth: 36,
    position: "relative",
  },
  tabText: {
    color: "#999",
    fontSize: 14,
    lineHeight: 22,
  },
  tabTextActive: {
    color: "#1a1a1a",
    fontWeight: "700",
    fontSize: 16,
    lineHeight: 22,
  },
  tabIndicator: {
    position: "absolute",
    bottom: -6,
    left: "50%",
    marginLeft: -6,
    width: 12,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "#FE1F4C",
  },
  // paddingBottom 1：部分 Android 屏幕密度下 32dp 取整后最后 1px 物理行落在
  // 横向滚动裁剪区外，选中态的圆角边框底部会被裁掉，留 1px 余量兼容
  gameTags: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    paddingRight: 16,
    paddingBottom: 1,
  },
  gameTag: {
    height: 32,
    paddingHorizontal: 6,
    borderRadius: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F5F6F7",
  },
  gameTagActive: {
    borderWidth: 0.5,
    borderColor: "#FE4267",
    backgroundColor: "#FFF5F7",
  },
  gameLogo: { width: 64, height: 64, borderRadius: 4 },
  serviceInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 8,
  },
  gameUnit: {
    fontSize: 11,
    fontWeight: 400,
    color: "#979799",
    lineHeight: 16,
    marginLeft: 2,
  },
  gameTagIcon: { width: 20, height: 20, borderRadius: 4 },
  gameText: {
    color: "#656566",
    fontSize: 12,
    lineHeight: 18,
  },
  gameTextActive: { color: "#0A0A0A", fontWeight: "600" },
  sectionHeader: {
    marginTop: 24,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitle: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  description: {
    marginTop: 14,
    color: "#656566",
    fontSize: 12,
    lineHeight: 18,
  },
  gallery: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 14 },
  // 默认空态 minHeight 240，这里收紧到插画+文案的紧凑高度
  galleryEmpty: { minHeight: 150 },
  galleryItem: {
    width: 62,
    height: 62,
    overflow: "hidden",
    borderRadius: 6,
    backgroundColor: "#ddd",
  },
  moreOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: { color: "#fff", fontSize: 18, fontWeight: "600" },
  successBackdrop: {
    flex: 1,
    paddingHorizontal: 36,
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.48)",
  },
  successDialog: {
    borderRadius: 20,
    backgroundColor: "#fff",
    alignItems: "center",
    padding: 28,
  },
  successMark: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8FFF3",
  },
  successMarkText: { color: "#19B879", fontSize: 30, fontWeight: "700" },
  successTitle: {
    marginTop: 16,
    color: "#111",
    fontSize: 20,
    fontWeight: "600",
  },
  successHint: {
    marginTop: 8,
    color: "#888",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  successButton: {
    alignSelf: "stretch",
    height: 46,
    marginTop: 24,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FE1F4C",
  },
  successButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  serviceTitle: { marginTop: 28 },
  serviceCard: {
    minHeight: 67,
    // 卡片之间间距 8；首张与上方「大神服务」标题间距 12
    marginTop: 8,
    padding: 12,
    borderRadius: 8,
    backgroundColor: "#F7F7F7",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  serviceCardFirst: { marginTop: 12 },
  serviceCopy: { flex: 1, minWidth: 0, gap: 6 },
  serviceRow: {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginRight: 12,
  },
  serviceGameTitle: {
    color: "#0A0A0A",
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 22,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  serviceName: {
    color: "#656566",
    fontSize: 12,
    fontWeight: "400",
    overflow: "hidden",
    textOverflow: "ellipsis",
    lineHeight: 18,
  },
  serviceMeta: { flexDirection: "row", alignItems: "center", minWidth: 0 },
  price: {
    color: "#FE1F4C",
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "600",
  },
  diamond: { color: "#FE1F4C", fontSize: 14 },
  metaText: {
    color: "#979799",
    fontSize: 11,
    lineHeight: 16,
    marginLeft: 8,
    flexShrink: 1,
  },
  orderButton: {
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#FE1F4C",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 2,
  },
  orderText: {
    color: "#fff",
    fontSize: 12,
    lineHeight: 18,
  },
  inlineState: { alignItems: "center", paddingVertical: 48 },
  empty: { alignItems: "center", paddingVertical: 48 },
  emptyText: { color: "#777", fontSize: 14 },
  emptyHint: {
    marginTop: 8,
    color: "#aaa",
    fontSize: 12,
  },
  reviewList: { marginHorizontal: 8, marginTop: 8 },
  reviewListItem: { marginHorizontal: 8 },
  reviewCard: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#fff",
  },
  reviewAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 0.5,
    borderColor: "#EBEBEB",
  },
  reviewBody: { flex: 1, minWidth: 0, gap: 4 },
  reviewTopLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  reviewerIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 },
  reviewer: {
    flexShrink: 1,
    color: "#999",
    fontSize: 12,
    lineHeight: 18,
  },
  reviewText: {
    color: "#333",
    fontSize: 14,
    lineHeight: 22,
  },
  reviewImages: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  reviewImage: { width: 57, height: 57, borderRadius: 6, overflow: "hidden" },
  reviewDate: {
    color: "#999",
    fontSize: 12,
    lineHeight: 18,
  },
  actionBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: "#fff",
    flexDirection: "row",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#eee",
  },
  followButton: {
    flex: 1,
    height: 42,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    alignItems: "center",
    justifyContent: "center",
  },
  followText: {
    color: "#111",
    fontSize: 16,
    fontWeight: "600",
  },
  chatButton: {
    flex: 1,
    height: 42,
    borderRadius: 7,
    backgroundColor: "#FE1F4C",
    alignItems: "center",
    justifyContent: "center",
  },
  chatText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  giftActionText: { fontSize: 14, lineHeight: 22, fontWeight: "500" },
});
