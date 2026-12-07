import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { checkChannelEntryCapacity } from "@/features/channel/channel-entry-capacity";
import { useChannelWindow } from "@/features/channel/channel-window";
import {
  ClubDetailMemberSkeletonList,
  ClubDetailSkeleton,
} from "@/features/home/components/ClubDetailSkeleton";
import { fetchClubGameLevels } from "@/features/match/api/match.api";
import { ClubQuickMatchSheet } from "@/features/match/components/ClubQuickMatchSheet";
import { tryRestoreActiveMatch } from "@/features/match/hooks/use-quick-match-session";
import { useCustomerDispatch } from "@/features/voice-room/use-customer-dispatch";
import { useCustomerServiceEntry } from "@/features/mine/hooks/use-customer-service-entry";
import { useClubChannelDirectory } from "@/features/channel/hooks/use-club-channel";
import { ClubRoomList } from "@/features/channel/club-room-list";
import { requireLogin } from "@/shared/navigation/require-login";
import { useVoicePlayer } from "@/shared/audio/use-voice-player";
import { SYSTEM_FONT } from "@/shared/theme/typography";
import { showToast } from "@/shared/ui/app-toast";
import { EmptyState, ErrorState } from "@/shared/ui/AsyncStates";
import { PaginationFooter } from "@/shared/ui/PaginationFooter";
import { CachedImage } from "@/shared/ui/CachedImage";
import { CompanionCard } from "@/shared/ui/CompanionCard";
import { Skeleton } from "@/shared/ui/Skeleton";
import { useAuthStore } from "@esports/auth";
import {
  Certificate24Regular,
  ChevronLeft24Regular,
  MoreHorizontal24Regular,
  Search24Regular,
} from "@fluentui/react-native-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchCompanionTags, type CompanionTag } from "../api/home.api";
import type {
  ClubDetail,
  ClubDetailGame,
  Companion,
  CompanionFilters,
  GameKey,
} from "../api/home.types";
import {
  createClubGameFilters,
  hasActiveClubGameFilters,
  resetClubGameFilters,
  type ClubGameFilters,
} from "../club-game-filters";
import {
  useClubCompanions,
  useClubDetail,
  useClubGameModes,
  usePriceList,
} from "../hooks/use-home-data";
import { createPagerSelection } from "@/shared/ui/pager-selection";
import PagerView from "react-native-pager-view";

// 切图资源（新设计稿：俱乐部主页 455-68151 / 490-84520 / 557-88105）
const bgClubImage = require("../../../../assets/home/bg-club.webp");
// 设计稿导航栏内容行高度 44（不含状态栏，状态栏高度由安全区 insets 提供）
const NAV_BAR_CONTENT_HEIGHT = 44;
const filterListIcon = require("../../../../assets/svgs/icon-filter-list.svg");
const filterListDefaultIcon = require("../../../../assets/svgs/icon-filter-list-default.svg");
const filterExpandArrowIcon = require("../../../../assets/svgs/filter-expand-arrow.svg");
const sheetCloseIcon = require("../../../../assets/svgs/icon-close.svg");
const introToggleIcon = require("../../../../assets/svgs/intro-toggle.svg");
const emptyStateIllustration = require("../../../../assets/svgs/empty-state-illustration.svg");
const customerIcon = require("../../../../assets/svgs/customer.svg");

// 设计稿色板
const COLORS = {
  brand: "#FE1F4C",
  brandLight: "#FE4267",
  textDark: "#0D0D0F",
  textTitle: "#0A0A0A",
  textSecondary: "#656566",
  textTertiary: "#979799",
  textQuaternary: "#7F7F80",
  white: "#FFFFFF",
  white60: "rgba(255, 255, 255, 0.6)",
  orangeBg: "#FFF4EB",
  orangeText: "#F5821D",
  gameTagText: "#B25C15",
  greenBg: "#E6FAEF",
  greenText: "#14A357",
  border: "#E9E9EB",
  // 筛选栏/筛选弹窗新样式色板（设计稿 98-62854 / 581-63648）
  gold: "#FCD769",
  chipBg: "#F0F1F2",
  pillBg: "#F7F7F7",
  pillSelectedBg: "#FFF5F5",
  redAccent: "#FE1F4C",
  railBg: "#F5F6F7",
  borderLight: "#EBEBEB",
  // L1 菜单/游戏筛选 pill 色板（设计稿 2931-109592）
  gameTabBg: "#F5F6F7",
  gameTabActiveBg: "#FFE5EB",
} as const;

/** 聚合筛选面板左侧分类栏（顺序对齐设计稿 581-63648） */
const FILTER_RAIL_SECTIONS = [
  { key: "gender", label: "性别" },
  { key: "status", label: "状态" },
  { key: "price", label: "价格" },
  { key: "mode", label: "模式" },
  { key: "level", label: "等级" },
  { key: "tag", label: "标签" },
] as const;

/** 确定按钮品牌渐变（设计稿 155deg，用 start/end 点近似） */
const FILTER_CONFIRM_GRADIENT = ["#FE1F4C", "#FF1F69"] as const;
const FILTER_CONFIRM_GRADIENT_START = { x: 0, y: 0 } as const;
const FILTER_CONFIRM_GRADIENT_END = { x: 0.42, y: 0.91 } as const;

/** pill 选项折叠阈值：超过 2 行（每行 3 个）时默认收起，点「展开收起」展开 */
const FILTER_PILL_COLLAPSED_COUNT = 6;

/** 折叠分区里已选项落在折叠范围（第 7 项及以后）时需要自动展开 */
function needsExpandForSelection(options: FilterPillOption[]): boolean {
  if (options.length <= FILTER_PILL_COLLAPSED_COUNT) {
    return false;
  }
  return options
    .slice(FILTER_PILL_COLLAPSED_COUNT)
    .some((option) => option.selected);
}

const memberKeyExtractor = (member: Companion) => String(member.profileId);

/** 新游戏初始筛选（模块级复用，只读不改，重置时才生成新对象） */
const INITIAL_GAME_FILTERS = createClubGameFilters();

type ClubMemberRowProps = {
  item: Companion;
  clubId: string;
  fromClubUserId?: string;
  fromSearchPage: boolean;
  gameName?: string;
  gameIconUrl?: string;
  voicePlayingUrl: string | null;
  onToggleVoice: (url: string) => void;
};

const ClubMemberRow = memo(function ClubMemberRow({
  item,
  clubId,
  fromClubUserId,
  fromSearchPage,
  gameName,
  gameIconUrl,
  voicePlayingUrl,
  onToggleVoice,
}: ClubMemberRowProps) {
  const onPress = useCallback(() => {
    if (fromClubUserId && fromClubUserId === String(item.userId)) {
      router.back();
      return;
    }
    router.push({
      pathname: "/profile",
      params: {
        clubId,
        userId: String(item.userId),
        fromClubId: clubId,
        ...(fromSearchPage ? { fromSearch: "1" } : {}),
      },
    });
  }, [clubId, fromClubUserId, fromSearchPage, item.userId]);

  return (
    <CompanionCard
      userId={item.userId}
      showAvatarFrame={false}
      badgeContent={<SessionUserBadges userId={item.userId} />}
      nickname={item.nickname}
      avatar={item.headImage ?? ""}
      sex={item.sex ?? 0}
      age={item.age ?? null}
      introTagText={item.tagName}
      introTagColor={item.tagBackgroundColor || "#474748"}
      gameName={item.gameName || gameName}
      gameIconUrl={gameIconUrl}
      modeName={item.modeName}
      levelName={item.levelName}
      serviceName={item.serviceName}
      signature={item.signature}
      onlineStatus={item.onlineStatus}
      gameStatus={item.gameStatus}
      price={item.price}
      orderCount={item.orderCount}
      voiceUrl={item.voiceUrl ?? null}
      voiceDurationSeconds={item.voiceDurationSeconds ?? null}
      voicePlayingUrl={voicePlayingUrl === item.voiceUrl ? voicePlayingUrl : null}
      onToggleVoice={onToggleVoice}
      onPress={onPress}
    />
  );
}, (previous, next) =>
  previous.item === next.item &&
  previous.clubId === next.clubId &&
  previous.fromClubUserId === next.fromClubUserId &&
  previous.fromSearchPage === next.fromSearchPage &&
  previous.gameName === next.gameName &&
  previous.gameIconUrl === next.gameIconUrl &&
  previous.onToggleVoice === next.onToggleVoice &&
  (previous.voicePlayingUrl === previous.item.voiceUrl) ===
    (next.voicePlayingUrl === next.item.voiceUrl));

/** 单个游戏的成员列表面板：pager 里一页一个游戏，各自独立分页查询与滚动位置 */
const ClubMemberPane = memo(function ClubMemberPane({
  club,
  game,
  filters,
  fromClubUserId,
  fromSearchPage,
  voicePlayingUrl,
  onToggleVoice,
  bottomInset,
}: {
  club: ClubDetail;
  game: ClubDetailGame;
  filters: ClubGameFilters;
  fromClubUserId?: string;
  fromSearchPage: boolean;
  voicePlayingUrl: string | null;
  onToggleVoice: (url: string) => void;
  bottomInset: number;
}) {
  const gameId = String(game.id);
  const companionFilters = useMemo<CompanionFilters>(
    () => ({
      clubId: club.id,
      gameId,
      priceSort: filters.priceSort,
      sex: filters.sex,
      gameStatus: filters.gameStatus,
      // 空闲中/游戏中都必须在线：离线用户的 gameStatus 不可信（可能残留为 1），
      // 只传 gameStatus 会把离线数据混进状态筛选；离线用户仅在状态不限时展示。
      onlineOnly: filters.gameStatus !== undefined ? true : undefined,
      gameModeId: filters.gameModeId,
      gameLevelId: filters.gameLevelId,
      tagId: filters.tagId,
    }),
    [club.id, gameId, filters],
  );
  const companionsQuery = useClubCompanions(companionFilters);
  const members = useMemo(
    () => companionsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [companionsQuery.data],
  );
  const loadMoreMembers = useCallback(() => {
    if (companionsQuery.hasNextPage && !companionsQuery.isFetching) {
      companionsQuery.fetchNextPage();
    }
  }, [companionsQuery]);
  const renderMember = useCallback(
    ({ item }: { item: Companion }) => (
      <ClubMemberRow
        item={item}
        clubId={club.id}
        fromClubUserId={fromClubUserId}
        fromSearchPage={fromSearchPage}
        gameName={game.name}
        gameIconUrl={game.iconUrl}
        voicePlayingUrl={voicePlayingUrl}
        onToggleVoice={onToggleVoice}
      />
    ),
    [
      club.id,
      fromClubUserId,
      fromSearchPage,
      game.name,
      game.iconUrl,
      voicePlayingUrl,
      onToggleVoice,
    ],
  );
  return (
    <FlatList
      data={members}
      keyExtractor={memberKeyExtractor}
      renderItem={renderMember}
      onEndReached={loadMoreMembers}
      onEndReachedThreshold={0.4}
      ItemSeparatorComponent={MemberCardSeparator}
      initialNumToRender={5}
      maxToRenderPerBatch={5}
      windowSize={5}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: 92 + bottomInset },
      ]}
      style={styles.listScroll}
      ListEmptyComponent={
        companionsQuery.isLoading ? (
          <ClubDetailMemberSkeletonList />
        ) : (
          <EmptyState message="暂无大神" style={styles.memberEmpty} />
        )
      }
      ListFooterComponent={
        members.length > 0 ? (
          <PaginationFooter
            loading={companionsQuery.isFetchingNextPage}
            hasMore={companionsQuery.hasNextPage}
            pageCount={companionsQuery.data?.pages.length}
            failed={companionsQuery.isFetchNextPageError}
            onRetry={companionsQuery.fetchNextPage}
          />
        ) : null
      }
    />
  );
});

export default function ClubDetailScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const { id, fromUserId, fromSearch } = useLocalSearchParams<{
    id?: string;
    fromUserId?: string | string[];
    fromSearch?: string | string[];
  }>();
  const fromClubUserId =
    typeof fromUserId === "string" && fromUserId.trim()
      ? fromUserId
      : undefined;
  const fromSearchPage = fromSearch === "1";
  const [game, setGame] = useState<GameKey>("");
  // 简介展开状态：默认收起两行，点击右下角按钮切换
  const [introExpanded, setIntroExpanded] = useState(false);
  // 简介测量结果：行数连同被测的简介内容一起记录，简介变化后测量层自动重新挂载测量（不用 effect 重置）
  const [introMeasured, setIntroMeasured] = useState({ intro: "", count: 0 });
  // 聚合筛选面板：左侧分类栏高亮项 + 各分区 y 坐标（点击左栏滚动定位）+ 模式/等级/标签折叠状态
  const [activeFilterSection, setActiveFilterSection] =
    useState<string>("gender");
  const [expandedSections, setExpandedSections] = useState<
    Record<string, boolean>
  >({});
  const filterSectionLayouts = useRef<Record<string, number>>({});
  const filterSectionsScrollRef = useRef<ScrollView | null>(null);
  const [isFilterSheetVisible, setFilterSheetVisible] = useState(false);
  const [showPriceEmptyModal, setShowPriceEmptyModal] = useState(false);
  const [quickMatchVisible, setQuickMatchVisible] = useState(false);
  const [moreMenuVisible, setMoreMenuVisible] = useState(false);
  const [moreMenuPosition, setMoreMenuPosition] = useState({ top: 0, right: 0 });
  const moreButtonRef = useRef<View | null>(null);
  // 背景图只需覆盖到白色列表面板顶部（导航+信息区+游戏页签），收敛高度避免整屏位图常驻；
  // 未量出前先按整屏高度渲染，量出后 listWrap 顶部 y 即背景图应有高度
  const [bgHeight, setBgHeight] = useState(0);
  const handleListWrapLayout = useCallback((event: LayoutChangeEvent) => {
    const top = event.nativeEvent.layout.y;
    setBgHeight((prev) => (Math.abs(top - prev) > 1 ? top : prev));
  }, []);
  const accessToken = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const checkingActiveRef = useRef(false);
  const { openCustomerService } = useCustomerServiceEntry();
  const { dispatch: dispatchReception } = useCustomerDispatch();

  /** 有进行中派单则恢复匹配中页；返回 true 表示已跳转 */
  const restoreActiveOrContinue = useCallback(async (): Promise<boolean> => {
    const token = useAuthStore.getState().accessToken;
    if (!requireLogin() || !token) {
      return true;
    }
    if (checkingActiveRef.current) return true;
    checkingActiveRef.current = true;
    // 不用 try/finally：React Compiler 当前不支持带 finally 的 try，会让整个组件跳过编译优化
    try {
      const restored = await tryRestoreActiveMatch(token, queryClient);
      checkingActiveRef.current = false;
      return restored;
    } catch (error) {
      checkingActiveRef.current = false;
      throw error;
    }
  }, [queryClient]);

  // 每个游戏独立记忆筛选，滑走再滑回来不丢状态（对齐订单页 scopeFilters 口径）
  const [filtersByGame, setFiltersByGame] = useState<Record<string, ClubGameFilters>>(
    {},
  );
  const changeGameFilters = useCallback((gameId: string, next: ClubGameFilters) => {
    setFiltersByGame((current) => ({ ...current, [gameId]: next }));
  }, []);
  const clubQuery = useClubDetail(id);
  const club = clubQuery.data;
  // 频道目录：非 null 即开通了频道大厅（控制「频道大厅」Tab 展示，并与底部「接待派单」按钮互斥，对齐 PC 端 hasChannelLobby）
  const channelDirectoryQuery = useClubChannelDirectory(club?.id);
  const clubChannel = channelDirectoryQuery.data;
  const hasChannelLobby = Boolean(clubChannel);
  // 频道目录未决（请求在途且尚无结果）：底部操作栏保持骨架占位，目录返回后按最终按钮数量一次性渲染，
  // 避免先按「未开通」渲染 4 个按钮、开通频道的俱乐部再缩成 3 个造成整行重排跳跃；
  // 查询失败时 isPending 置 false，仍按既有口径落到「未开通」的 4 按钮态
  const channelDirectoryPending = channelDirectoryQuery.isPending;
  const [mainTab, setMainTab] = useState<"companions" | "channel">("companions");
  // 频道大厅进入意图：用 ref 暂存（不进 useFocusEffect 依赖，避免跳登录页转场期间回调重跑把意图清掉）；
  // 登录成功返回本页后自动续做（对齐 PC 端 waitingForLogin）
  const pendingChannelEntryRef = useRef<string | null>(null);
  const channelNavigationRef = useRef(false);
  /** 进入频道大厅页：带 roomId 定向进房（校验房间仍上架）；不带 roomId 由大厅页自动进入第一个无密码频道（老入口行为） */
  const enterChannelLobby = useCallback(async (roomId?: string) => {
    if (!club || !clubChannel) {
      return;
    }
    if (channelNavigationRef.current) {
      return;
    }
    if (roomId && !clubChannel.nodes.some((node) => node.nodeType === "ROOM" && String(node.roomId) === roomId)) {
      showToast("房间已下架，请刷新列表后重试");
      return;
    }
    channelNavigationRef.current = true;
    try {
      const token = useAuthStore.getState().accessToken;
      if (!token) {
        return;
      }
      await checkChannelEntryCapacity(String(club.id), String(clubChannel.id), token, roomId);
      if (useAuthStore.getState().accessToken !== token) {
        return;
      }
      useChannelWindow.getState().open({ clubId: String(club.id), channelId: String(clubChannel.id), roomId });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "暂时无法进入频道，请稍后重试");
    } finally {
      channelNavigationRef.current = false;
    }
  }, [club, clubChannel]);
  /** 频道大厅 Tab：仅切换页内内容区，不跳转 */
  const openChannelLobby = useCallback(() => {
    setMainTab("channel");
  }, []);
  const selectChannelRoom = useCallback((room: { id: string | number }) => {
    const roomId = String(room.id);
    if (!requireLogin()) {
      pendingChannelEntryRef.current = roomId;
      return;
    }
    enterChannelLobby(roomId);
  }, [enterChannelLobby]);
  // 从登录页返回本页时检查意图：登录成功则直接进入频道大厅，取消登录则清除意图
  useFocusEffect(
    useCallback(() => {
      const roomId = pendingChannelEntryRef.current;
      if (roomId === null) {
        return;
      }
      pendingChannelEntryRef.current = null;
      const { accessToken, user } = useAuthStore.getState();
      if (accessToken && user) {
        enterChannelLobby(roomId || undefined);
      }
    }, [enterChannelLobby]),
  );
  // 简介真实行数：仅当测量结果对应当前简介时有效，否则视为未测量
  const introLineCount =
    introMeasured.intro === club?.intro ? introMeasured.count : 0;

  const handleReceptionPress = useCallback(async () => {
    const restored = await restoreActiveOrContinue();
    if (restored) return;
    void dispatchReception({ clubId: club?.id });
  }, [club?.id, dispatchReception, restoreActiveOrContinue]);

  const handleQuickMatchPress = useCallback(async () => {
    const restored = await restoreActiveOrContinue();
    if (restored) return;
    setQuickMatchVisible(true);
  }, [restoreActiveOrContinue]);

  const toggleMoreMenu = useCallback(() => {
    // 已展开时再点三点直接收起
    if (moreMenuVisible) {
      setMoreMenuVisible(false);
      return;
    }
    // 菜单锚定到右上角「更多」按钮正下方，先量按钮在窗口中的位置再弹出
    moreButtonRef.current?.measureInWindow((x, y, width, height) => {
      setMoreMenuPosition({
        top: y + height + 4,
        right: windowWidth - x - width,
      });
      setMoreMenuVisible(true);
    });
  }, [moreMenuVisible, windowWidth]);

  const handleQualificationPress = useCallback(() => {
    setMoreMenuVisible(false);
    router.push({
      pathname: "/club/qualification",
      params: { id: club?.id },
    });
  }, [club?.id]);
  const tagsQuery = useQuery({
    queryKey: ["companion-tags", club?.id],
    queryFn: ({ signal }) => fetchCompanionTags(club!.id, signal),
    enabled: Boolean(club?.id),
  });
  // 预拉价目表配置：页面被删除/停用时接口降级为空列表，点击价目表时直接弹"暂无价目表"而不是进报错页
  const priceConfigQuery = usePriceList(club?.pageConfigGroupId);
  const games = useMemo(() => club?.games ?? [], [club?.games]);
  const selectedGame = game || String(games[0]?.id ?? "");
  const activeGameIndex = games.findIndex((item) => String(item.id) === selectedGame);
  // 当前游戏的筛选（未操作过的游戏回落到初始筛选）
  const activeFilters = filtersByGame[selectedGame] ?? INITIAL_GAME_FILTERS;
  const modesQuery = useClubGameModes(selectedGame, club?.id);
  // 等级列表依赖当前游戏已选模式（接口按 gameModeId 查询），且需要登录态
  const levelsQuery = useQuery({
    queryKey: ["club-game-levels", activeFilters.gameModeId, accessToken],
    queryFn: ({ signal }) =>
      fetchClubGameLevels(
        String(activeFilters.gameModeId),
        accessToken as string,
        signal,
      ),
    enabled: Boolean(activeFilters.gameModeId && accessToken),
  });
  const voicePlayer = useVoicePlayer();
  const focused = useIsFocused();
  const stopVoice = voicePlayer.stop;
  // 从详情页 push 进入成员主页/下单等页面时本页不卸载，需失焦主动停语音，
  // 避免与新页面的语音播放器叠音。口径同 GodListScreen/ProfileScreen。
  useEffect(() => {
    if (!focused) {
      stopVoice();
    }
  }, [focused, stopVoice]);
  const quickMatchClub = useMemo(
    () => (club ? { id: club.id, name: club.name } : { id: "", name: "" }),
    [club],
  );
  // 筛选底部弹窗（原始实现：蒙层渐隐 + 白色面板上滑）
  const [filterBackdropOpacity] = useState(() => new Animated.Value(0));
  const [filterSheetTranslateY] = useState(
    () => new Animated.Value(windowHeight),
  );
  const isFilterSheetClosing = useRef(false);

  useEffect(() => {
    if (!isFilterSheetVisible) {
      return;
    }
    filterBackdropOpacity.setValue(0);
    filterSheetTranslateY.setValue(windowHeight);
    // iOS 下 Modal 关闭后子树仍挂载，重开面板时需把右侧选项区滚回顶部
    // （Android 因 Modal 卸载子树自动复位，scrollTo 空滚无害）
    requestAnimationFrame(() => {
      filterSectionsScrollRef.current?.scrollTo({ y: 0, animated: false });
    });
    const animation = Animated.parallel([
      Animated.timing(filterBackdropOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(filterSheetTranslateY, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    animation.start();
    return () => animation.stop();
  }, [
    filterBackdropOpacity,
    filterSheetTranslateY,
    isFilterSheetVisible,
    windowHeight,
  ]);

  function openFilterSheet() {
    if (isFilterSheetVisible) {
      return;
    }
    isFilterSheetClosing.current = false;
    setActiveFilterSection(FILTER_RAIL_SECTIONS[0].key);
    // 折叠分区里已选项超出折叠范围时自动展开，否则选中项被藏起来没有任何提示
    setExpandedSections({
      mode: needsExpandForSelection(modeOptions),
      level: needsExpandForSelection(levelOptions),
      tag: needsExpandForSelection(tagOptions),
    });
    setFilterSheetVisible(true);
  }

  function closeFilterSheet() {
    if (!isFilterSheetVisible || isFilterSheetClosing.current) {
      return;
    }
    isFilterSheetClosing.current = true;
    Animated.parallel([
      Animated.timing(filterBackdropOpacity, {
        toValue: 0,
        duration: 160,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(filterSheetTranslateY, {
        toValue: windowHeight,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (!finished) {
        // 关闭动画被打断（如窗口尺寸变化触发打开 useEffect 停掉动画）时复位标记，
        // 否则 isFilterSheetClosing 永远为 true，面板关不掉
        isFilterSheetClosing.current = false;
        return;
      }
      setFilterSheetVisible(false);
      isFilterSheetClosing.current = false;
    });
  }

  function handleResetFilters() {
    changeGameFilters(selectedGame, resetClubGameFilters());
  }

  // 已访问游戏保留挂载状态（列表滚动位置/筛选不丢），相邻游戏提前挂载以支持跟手滑动
  const [mountedGames, setMountedGames] = useState<Record<string, boolean>>({});
  const selectGame = useCallback((nextGameId: string) => {
    setMountedGames((current) =>
      current[nextGameId] ? current : { ...current, [nextGameId]: true },
    );
    setGame(nextGameId);
  }, []);
  const shouldMountGame = useCallback(
    (gameId: string) => {
      const index = games.findIndex((item) => String(item.id) === gameId);
      return (
        Boolean(mountedGames[gameId]) ||
        (index >= 0 && Math.abs(index - activeGameIndex) <= 1)
      );
    },
    [games, mountedGames, activeGameIndex],
  );
  const pagerRef = useRef<PagerView>(null);
  const pagerIndexRef = useRef(0);
  const [pagerSelection] = useState(createPagerSelection);
  // 点击游戏页签 → pager 跟随切页（request 屏蔽切页过程中的原生回写）
  useEffect(() => {
    if (activeGameIndex < 0 || pagerIndexRef.current === activeGameIndex) {
      return;
    }
    pagerIndexRef.current = activeGameIndex;
    pagerSelection.request(activeGameIndex);
    pagerRef.current?.setPage(activeGameIndex);
  }, [activeGameIndex, pagerSelection]);
  const onPageSelected = useCallback(
    (event: { nativeEvent: { position: number } }) => {
      const index = event.nativeEvent.position;
      if (!pagerSelection.select(index)) {
        return;
      }
      pagerIndexRef.current = index;
      const item = games[index];
      if (item) {
        selectGame(String(item.id));
      }
    },
    [pagerSelection, games, selectGame],
  );
  const renderTag = useCallback(
    ({ item: tag }: { item: CompanionTag }) => {
      const selected = activeFilters.tagId === tag.id;
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tag.name}
          accessibilityState={{ selected }}
          style={[
            styles.filterTagChip,
            selected && styles.filterTagChipSelected,
          ]}
          onPress={() =>
            changeGameFilters(selectedGame, {
              ...activeFilters,
              tagId: selected ? undefined : tag.id,
            })
          }
        >
          <Text
            numberOfLines={1}
            style={[
              styles.filterTagText,
              selected && styles.filterTagTextSelected,
            ]}
          >
            {tag.name}
          </Text>
        </Pressable>
      );
    },
    [activeFilters, changeGameFilters, selectedGame],
  );
  // 是否存在生效中的筛选项：筛选按钮据此显示红色/深色（与面板是否展开无关）
  const hasActiveFilters = hasActiveClubGameFilters(activeFilters);
  // 聚合筛选面板各分区选项（读写当前游戏的筛选记忆；引用稳定性交给 React Compiler 自动记忆化）
  const sexOptions: FilterPillOption[] = [
    {
      key: "all",
      label: "不限",
      selected: activeFilters.sex === undefined,
      onPress: () =>
        changeGameFilters(selectedGame, { ...activeFilters, sex: undefined }),
    },
    {
      key: "male",
      label: "男",
      selected: activeFilters.sex === 1,
      onPress: () =>
        changeGameFilters(selectedGame, { ...activeFilters, sex: 1 }),
    },
    {
      key: "female",
      label: "女",
      selected: activeFilters.sex === 2,
      onPress: () =>
        changeGameFilters(selectedGame, { ...activeFilters, sex: 2 }),
    },
  ];
  const statusOptions: FilterPillOption[] = [
    {
      key: "all",
      label: "不限",
      selected: activeFilters.gameStatus === undefined,
      onPress: () =>
        changeGameFilters(selectedGame, {
          ...activeFilters,
          gameStatus: undefined,
        }),
    },
    {
      key: "idle",
      label: "空闲中",
      selected: activeFilters.gameStatus === 0,
      onPress: () =>
        changeGameFilters(selectedGame, { ...activeFilters, gameStatus: 0 }),
    },
    {
      key: "playing",
      label: "游戏中",
      selected: activeFilters.gameStatus === 1,
      onPress: () =>
        changeGameFilters(selectedGame, { ...activeFilters, gameStatus: 1 }),
    },
  ];
  const priceOptions: FilterPillOption[] = [
    {
      key: "default",
      label: "默认排序",
      selected: activeFilters.priceSort === "DEFAULT",
      onPress: () =>
        changeGameFilters(selectedGame, {
          ...activeFilters,
          priceSort: "DEFAULT",
        }),
    },
    {
      key: "asc",
      label: "从低到高",
      selected: activeFilters.priceSort === "ASC",
      onPress: () =>
        changeGameFilters(selectedGame, { ...activeFilters, priceSort: "ASC" }),
    },
    {
      key: "desc",
      label: "从高到低",
      selected: activeFilters.priceSort === "DESC",
      onPress: () =>
        changeGameFilters(selectedGame, {
          ...activeFilters,
          priceSort: "DESC",
        }),
    },
  ];
  const modeOptions: FilterPillOption[] = [
    {
      key: "all",
      label: "不限",
      selected: activeFilters.gameModeId === undefined,
      onPress: () =>
        changeGameFilters(selectedGame, {
          ...activeFilters,
          gameModeId: undefined,
          gameLevelId: undefined,
        }),
    },
    ...(modesQuery.data ?? []).map((mode) => ({
      key: String(mode.id),
      label: mode.modeName,
      selected: activeFilters.gameModeId === mode.id,
      onPress: () =>
        changeGameFilters(selectedGame, {
          ...activeFilters,
          gameModeId: mode.id,
          // 模式变化后等级需重新选择
          gameLevelId: undefined,
        }),
    })),
  ];
  const levelOptions: FilterPillOption[] =
    !activeFilters.gameModeId || !accessToken
      ? []
      : [
          {
            key: "all",
            label: "不限",
            selected: activeFilters.gameLevelId === undefined,
            onPress: () =>
              changeGameFilters(selectedGame, {
                ...activeFilters,
                gameLevelId: undefined,
              }),
          },
          ...(levelsQuery.data ?? []).map((level) => ({
            key: String(level.id),
            label: level.name,
            selected: activeFilters.gameLevelId === Number(level.id),
            onPress: () =>
              changeGameFilters(selectedGame, {
                ...activeFilters,
                gameLevelId: Number(level.id),
              }),
          })),
        ];
  const tagOptions: FilterPillOption[] = [
    {
      key: "all",
      label: "不限",
      selected: activeFilters.tagId === undefined,
      onPress: () =>
        changeGameFilters(selectedGame, {
          ...activeFilters,
          tagId: undefined,
        }),
    },
    ...(tagsQuery.data ?? []).map((tag) => ({
      key: String(tag.id),
      label: tag.name,
      selected: activeFilters.tagId === tag.id,
      onPress: () =>
        changeGameFilters(selectedGame, { ...activeFilters, tagId: tag.id }),
    })),
  ];
  // 等级区提示：未选模式 / 未登录时替代选项行展示
  const levelHint = !activeFilters.gameModeId
    ? "请先选择「模式」后再选择等级"
    : !accessToken
      ? "登录后可选择等级"
      : null;
  const handleToggleSection = useCallback((key: "mode" | "level" | "tag") => {
    setExpandedSections((previous) => ({ ...previous, [key]: !previous[key] }));
  }, []);
  const handleSectionsScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // 滚动时同步左侧分类栏高亮：取最后一个起始位置越过当前视口顶部的分区
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      // 滚到底部时强制高亮最后一个分区：短内容下最大偏移量够不到「标签」的 y，否则永远高亮不到
      const isAtBottom =
        contentSize.height - layoutMeasurement.height - contentOffset.y < 24;
      let current: string = FILTER_RAIL_SECTIONS[FILTER_RAIL_SECTIONS.length - 1].key;
      if (!isAtBottom) {
        current = FILTER_RAIL_SECTIONS[0].key;
        for (const { key } of FILTER_RAIL_SECTIONS) {
          const y = filterSectionLayouts.current[key];
          if (y !== undefined && y <= contentOffset.y + 24) {
            current = key;
          }
        }
      }
      setActiveFilterSection(current);
    },
    [],
  );

  if (clubQuery.isLoading) {
    return (
      <ClubDetailSkeleton topInset={insets.top} bottomInset={insets.bottom} />
    );
  }
  if (clubQuery.isError || !club) {
    return <ErrorState onRetry={() => void clubQuery.refetch()} />;
  }
  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      {/* 顶部背景切图（设计稿 top bg-club）：高度收敛到列表面板顶部，
          cover 缩放由宽度主导时与整屏渲染显示同一顶部内容，contentPosition="top" 保证不裁到中段 */}
      <Image
        source={bgClubImage}
        style={[styles.background, { height: bgHeight > 0 ? bgHeight : windowHeight }]}
        contentFit="cover"
        contentPosition="top"
        pointerEvents="none"
      />
      {/* 导航栏：返回 + 搜索 + 客服 */}
      <View
        style={[
          styles.nav,
          {
            paddingTop: insets.top,
            height: insets.top + NAV_BAR_CONTENT_HEIGHT,
          },
        ]}
      >
        <Pressable
          accessibilityLabel="返回"
          hitSlop={10}
          onPress={() => router.back()}
        >
          <ChevronLeft24Regular color={COLORS.white} width={24} height={24} />
        </Pressable>
        <View style={styles.navActions}>
          <Pressable
            accessibilityLabel="搜索"
            hitSlop={10}
            style={styles.navActionButton}
            onPress={() => {
              // 搜索页已在栈内时弹回它，避免 搜索/俱乐部/个人主页 反复跳转无限套娃
              if (fromSearchPage) {
                router.dismissTo({
                  pathname: "/search",
                  params: { type: "user", clubId: club.id },
                });
                return;
              }
              router.push({
                pathname: "/search",
                params: { type: "user", clubId: club.id },
              });
            }}
          >
            <Search24Regular color={COLORS.white} width={24} height={24} />
          </Pressable>
          <Pressable
            accessibilityLabel="在线客服"
            hitSlop={10}
            style={[styles.navActionButton, styles.navActionCustomer]}
            onPress={openCustomerService}
          >
            <Image source={customerIcon} style={{ width: 24, height: 24 }} />
          </Pressable>
          <View ref={moreButtonRef} collapsable={false}>
            <Pressable
              accessibilityLabel="更多操作"
              hitSlop={10}
              style={styles.navActionButton}
              onPress={toggleMoreMenu}
            >
              <MoreHorizontal24Regular
                color={COLORS.white}
                width={24}
                height={24}
              />
            </Pressable>
          </View>
        </View>
      </View>
      {/* 俱乐部信息区（毛玻璃面板，圆角 12 顶部） */}
      <View style={styles.infoSection}>
        <View style={styles.infoMain}>
          <CachedImage
            source={club.logoUrl ? { uri: club.logoUrl } : undefined}
            style={styles.clubLogo}
            contentFit="cover"
          />
          <View style={styles.clubCopy}>
            <View style={styles.clubTitleRow}>
              <Text numberOfLines={1} style={styles.clubName}>
                {club.name}
              </Text>
              {club.clubTag ? (
                <View style={styles.clubTag}>
                  <Text numberOfLines={1} style={styles.clubTagText}>
                    {club.clubTag}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={styles.clubMetaRow}>
              <View style={styles.clubMetaItem}>
                <Text style={styles.clubMetaLabel}>成员</Text>
                <Text style={styles.clubMetaValue}>{club.memberCount}人</Text>
              </View>
              <View style={styles.clubMetaItem}>
                <Text style={styles.clubMetaLabel}>俱乐部ID</Text>
                <Text style={styles.clubMetaValue}>{club.clubCode ?? club.id}</Text>
              </View>
            </View>
          </View>
        </View>
        <View style={styles.introBlock}>
          {/* 隐藏测量层：不限制行数，取真实行数判断是否展示展开按钮；
              量完即卸载避免整段简介二次排版常驻，简介内容变化时重置行数重新测量 */}
          {club.intro && introMeasured.intro !== club.intro ? (
            <Text
              numberOfLines={undefined}
              onTextLayout={(event) => {
                setIntroMeasured({
                  intro: club.intro,
                  count: event.nativeEvent.lines.length,
                });
              }}
              style={[styles.introText, styles.introTextMeasure]}
            >
              {club.intro}
            </Text>
          ) : null}
          <Text
            numberOfLines={introExpanded ? undefined : 2}
            style={styles.introText}
          >
            {club.intro}
          </Text>
          {introLineCount > 2 ? (
            <Pressable
              accessibilityLabel={introExpanded ? "收起简介" : "展开简介"}
              hitSlop={6}
              style={styles.introToggle}
              onPress={() => setIntroExpanded(!introExpanded)}
            >
              <Image
                source={introToggleIcon}
                style={[
                  styles.introToggleIcon,
                  introExpanded && styles.introToggleIconExpanded,
                ]}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      {/* 成员列表面板（白色圆角容器：L1 菜单 + 游戏筛选 + 固定筛选栏 + 成员 pager，筛选栏不随列表滚动，
          列表区左右滑动切换游戏页签，与游戏筛选行双向同步） */}
      <View style={styles.listWrap} onLayout={handleListWrapLayout}>
        {/* L1 菜单常驻展示；「频道大厅」仅开通频道的俱乐部显示 */}
        <ClubMainTabs
          showChannel={hasChannelLobby}
          activeTab={mainTab}
          onCompanionsPress={() => setMainTab("companions")}
          onChannelPress={openChannelLobby}
        />
        {mainTab === "channel" && hasChannelLobby ? <ClubRoomList clubId={club.id} onEnterRoom={selectChannelRoom} /> : <>
        {/* 游戏筛选 pill 行 */}
        <ClubGameTabBar games={games} selectedGame={selectedGame} onSelect={selectGame} />
        <View style={styles.filterBar}>
          <FlatList
            horizontal
            data={tagsQuery.data ?? []}
            keyExtractor={(tag) => String(tag.id)}
            renderItem={renderTag}
            showsHorizontalScrollIndicator={false}
            style={styles.filterTagScroll}
            contentContainerStyle={styles.filterTagRow}
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={5}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="展开筛选"
            hitSlop={6}
            style={styles.filterExpandButton}
            onPress={openFilterSheet}
          >
            <Image
              accessibilityIgnoresInvertColors
              source={hasActiveFilters ? filterListIcon : filterListDefaultIcon}
              style={styles.filterExpandIcon}
            />
          </Pressable>
        </View>
        {games.length === 0 ? (
          <EmptyState message="暂无大神" style={styles.memberEmpty} />
        ) : (
          <PagerView
            ref={pagerRef}
            style={styles.memberPager}
            initialPage={Math.max(activeGameIndex, 0)}
            onPageSelected={onPageSelected}
          >
            {games.map((item) => {
              const gameId = String(item.id);
              return (
                <View key={gameId} style={styles.memberPane} collapsable={false}>
                  {shouldMountGame(gameId) ? (
                    <ClubMemberPane
                      club={club}
                      game={item}
                      filters={filtersByGame[gameId] ?? INITIAL_GAME_FILTERS}
                      fromClubUserId={fromClubUserId}
                      fromSearchPage={fromSearchPage}
                      voicePlayingUrl={voicePlayer.playingUrl}
                      onToggleVoice={voicePlayer.toggle}
                      bottomInset={insets.bottom}
                    />
                  ) : null}
                </View>
              );
            })}
          </PagerView>
        )}
        </>}
      </View>
      {/* 筛选底部弹窗（聚合面板：左分类栏 + 右选项区 + 重置/确定） */}
      <Modal
        transparent
        visible={isFilterSheetVisible}
        animationType="none"
        onRequestClose={closeFilterSheet}
      >
        <Animated.View
          style={[styles.filterBackdrop, { opacity: filterBackdropOpacity }]}
        >
          <Pressable
            accessibilityLabel="关闭筛选弹窗"
            onPress={closeFilterSheet}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            style={[
              styles.filterSheet,
              // 兼容手势/三键导航条机型：底部预留安全区，避免最后一项被系统导航栏遮挡
              { paddingBottom: Math.max(insets.bottom, 28) },
              { transform: [{ translateY: filterSheetTranslateY }] },
            ]}
          >
            <View style={styles.filterSheetHeader}>
              <Text style={styles.filterSheetTitle}>筛选</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭"
                hitSlop={8}
                style={styles.filterSheetClose}
                onPress={closeFilterSheet}
              >
                <Image
                  accessibilityIgnoresInvertColors
                  source={sheetCloseIcon}
                  style={styles.filterSheetCloseIcon}
                />
              </Pressable>
            </View>
            <View style={styles.filterSheetBody}>
              <View style={styles.filterRail}>
                {FILTER_RAIL_SECTIONS.map(({ key, label }) => {
                  const active = activeFilterSection === key;
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.filterRailItem,
                        active && styles.filterRailItemActive,
                      ]}
                      onPress={() => {
                        setActiveFilterSection(key);
                        const y = filterSectionLayouts.current[key];
                        if (y !== undefined) {
                          filterSectionsScrollRef.current?.scrollTo({
                            y: Math.max(y - 8, 0),
                            animated: true,
                          });
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.filterRailText,
                          active && styles.filterRailTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <FilterSheetSections
                sexOptions={sexOptions}
                statusOptions={statusOptions}
                priceOptions={priceOptions}
                modeOptions={modeOptions}
                levelOptions={levelOptions}
                tagOptions={tagOptions}
                expandedSections={expandedSections}
                levelHint={levelHint}
                onToggleSection={handleToggleSection}
                sectionsScrollRef={filterSectionsScrollRef}
                sectionLayoutsRef={filterSectionLayouts}
                onSectionsScroll={handleSectionsScroll}
              />
            </View>
            <View style={styles.filterSheetFooter}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="重置筛选"
                style={({ pressed }) => [
                  styles.filterResetButton,
                  pressed && styles.filterResetButtonPressed,
                ]}
                onPress={handleResetFilters}
              >
                <Text style={styles.filterResetButtonText}>重置</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="确定"
                style={styles.filterConfirmButton}
                onPress={closeFilterSheet}
              >
                <LinearGradient
                  colors={FILTER_CONFIRM_GRADIENT}
                  start={FILTER_CONFIRM_GRADIENT_START}
                  end={FILTER_CONFIRM_GRADIENT_END}
                  style={styles.filterConfirmGradient}
                >
                  <Text style={styles.filterConfirmButtonText}>确定</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </Animated.View>
        </Animated.View>
      </Modal>
      <Modal
        transparent
        visible={showPriceEmptyModal}
        animationType="fade"
        onRequestClose={() => setShowPriceEmptyModal(false)}
      >
        <Pressable
          accessibilityLabel="关闭暂无价目表提示"
          accessibilityRole="button"
          onPress={() => setShowPriceEmptyModal(false)}
          style={styles.priceEmptyBackdrop}
        >
          <Pressable style={styles.priceEmptyCard} onPress={() => undefined}>
            <Pressable
              accessibilityLabel="关闭"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setShowPriceEmptyModal(false)}
              style={styles.priceEmptyClose}
            >
              <Text style={styles.priceEmptyCloseText}>×</Text>
            </Pressable>
            <Image
              accessibilityIgnoresInvertColors
              contentFit="contain"
              source={emptyStateIllustration}
              style={styles.priceEmptyIllustration}
            />
            <Text style={styles.priceEmptyTitle}>暂无价目表</Text>
            <Text style={styles.priceEmptyHint}>
              该俱乐部暂未发布价目表，请稍后再来看看
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowPriceEmptyModal(false)}
              style={({ pressed }) => [
                styles.priceEmptyButton,
                pressed && styles.priceEmptyButtonPressed,
              ]}
            >
              <Text style={styles.priceEmptyButtonText}>知道了</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      {/* 底部操作栏：价目表 + 盼享卡 + 一键匹配；未开通频道大厅的俱乐部额外展示「接待派单」（与「频道大厅」Tab 互斥）；两个 Tab 下都常驻不消失 */}
      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, 8) },
        ]}
      >
        {channelDirectoryPending ? (
          // 频道目录在途：先按 4 个等宽胶囊占位（延续整页骨架底栏的样式，两个主操作用品牌浅色），
          // 目录返回后直接切换为真实按钮，消除「先 4 后 3」的整行宽度重排跳跃
          <>
            <Skeleton height={42} radius={8} style={styles.bottomAction} />
            <Skeleton height={42} radius={8} style={styles.bottomAction} />
            <Skeleton height={42} radius={8} style={styles.bottomAction} baseColor="#FFD3DB" highlightColor="#FFE9EC" />
            <Skeleton height={42} radius={8} style={styles.bottomAction} baseColor="#FFD3DB" highlightColor="#FFE9EC" />
          </>
        ) : (
          <>
        <Pressable
          accessibilityRole="button"
          style={[styles.bottomAction, styles.secondaryAction]}
          onPress={() => {
            // 未配置价目表链接，或链接指向的页面配置已删除/停用（预拉结果为空）时，弹"暂无价目表"提示
            if (
              !club.pageConfigGroupId ||
              (priceConfigQuery.isSuccess && priceConfigQuery.data.length === 0)
            ) {
              setShowPriceEmptyModal(true);
              return;
            }
            router.push({
              pathname: "/club/price-list",
              params: { groupId: club.pageConfigGroupId },
            });
          }}
        >
          <Text numberOfLines={1} style={styles.bottomActionText}>价目表</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[styles.bottomAction, styles.secondaryAction]}
          onPress={() => router.push({
            pathname: "/panxiang-card",
            params: { clubId: String(club.id) },
          })}
        >
          <Text numberOfLines={1} style={styles.bottomActionText}>盼享卡</Text>
        </Pressable>
        {/* 接待派单与「频道大厅」Tab 互斥：开通频道大厅的俱乐部走频道派单，不再展示接待派单 */}
        {!hasChannelLobby ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.bottomAction, styles.primaryAction]}
            onPress={handleReceptionPress}
          >
            <Text numberOfLines={1} style={[styles.bottomActionText, styles.primaryActionText]}>接待派单</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          style={[styles.bottomAction, styles.primaryAction]}
          onPress={handleQuickMatchPress}
        >
          <Text numberOfLines={1} style={[styles.bottomActionText, styles.primaryActionText]}>一键匹配</Text>
        </Pressable>
          </>
        )}
      </View>
      <ClubQuickMatchSheet
        visible={quickMatchVisible}
        onClose={() => setQuickMatchVisible(false)}
        club={quickMatchClub}
        games={games.map((g) => ({
          id: String(g.id),
          name: g.name,
          iconUrl: g.iconUrl,
        }))}
        initialGameId={selectedGame || undefined}
      />
      {moreMenuVisible ? (
        <>
          <Pressable
            accessibilityLabel="关闭更多操作"
            onPress={() => setMoreMenuVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.moreMenu,
              {
                top: moreMenuPosition.top,
                right: moreMenuPosition.right,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="营业资质"
              style={({ pressed }) => [
                styles.moreMenuItem,
                pressed && styles.moreMenuItemPressed,
              ]}
              onPress={handleQualificationPress}
            >
              <Certificate24Regular color={COLORS.textDark} width={18} height={18} />
              <Text style={styles.moreMenuItemText}>营业资质</Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

/** L1 菜单：大神陪玩 / 频道大厅（设计稿 2931-109592；频道大厅仅在俱乐部开通频道时展示） */
const ClubMainTabs = memo(function ClubMainTabs({
  showChannel,
  activeTab,
  onCompanionsPress,
  onChannelPress,
}: {
  showChannel: boolean;
  activeTab: "companions" | "channel";
  onCompanionsPress: () => void;
  onChannelPress: () => void;
}) {
  return (
    <View style={styles.mainTabBar}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: activeTab === "companions" }} onPress={onCompanionsPress} style={styles.mainTab}>
        <Text style={activeTab === "companions" ? styles.mainTabTextActive : styles.mainTabText}>大神陪玩</Text>
        {activeTab === "companions" ? <View style={styles.mainTabIndicatorWrap} pointerEvents="none">
          <View style={styles.mainTabIndicator} />
        </View> : null}
      </Pressable>
      {showChannel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="频道大厅"
          accessibilityState={{ selected: activeTab === "channel" }}
          hitSlop={8}
          style={styles.mainTab}
          onPress={onChannelPress}
        >
          <Text style={activeTab === "channel" ? styles.mainTabTextActive : styles.mainTabText}>频道大厅</Text>
          {activeTab === "channel" ? <View style={styles.mainTabIndicatorWrap} pointerEvents="none"><View style={styles.mainTabIndicator} /></View> : null}
        </Pressable>
      ) : null}
    </View>
  );
});

/** 游戏筛选 pill：选中为品牌浅底红边，未选中浅灰底（设计稿 2931-109592） */
const GameTab = memo(function GameTab({
  gameId,
  label,
  iconUrl,
  active,
  onSelect,
}: {
  gameId: string;
  label: string;
  iconUrl?: string;
  active: boolean;
  onSelect: (gameId: string) => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={[styles.gameTab, active && styles.gameTabActive]}
      onPress={() => onSelect(gameId)}
    >
      <View style={styles.gameTabIcon}>
        {iconUrl ? (
          <CachedImage
            source={{ uri: iconUrl }}
            style={styles.gameTabIconImage}
          />
        ) : (
          <View style={styles.gameTabIconFallback} />
        )}
      </View>
      <Text numberOfLines={1} style={styles.gameTabText}>
        {label}
      </Text>
    </Pressable>
  );
});

const ClubGameTabBar = memo(function ClubGameTabBar({
  games,
  selectedGame,
  onSelect,
}: {
  games: ClubDetailGame[];
  selectedGame: string;
  onSelect: (gameId: string) => void;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [layouts, setLayouts] = useState<Record<string, { left: number; width: number }>>({});
  const onBarLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportWidth(event.nativeEvent.layout.width);
  }, []);
  const onContentSizeChange = useCallback((width: number) => {
    setContentWidth((current) => (current === width ? current : width));
  }, []);
  const onTabLayout = useCallback((gameId: string, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setLayouts((current) =>
      current[gameId]?.left === x && current[gameId]?.width === width
        ? current
        : { ...current, [gameId]: { left: x, width } },
    );
  }, []);
  // 选中页签滚向可视区中间，两端夹紧；内容比视口窄时无需滚动（对齐订单页顶部 tab 手感）
  useEffect(() => {
    const layout = layouts[selectedGame];
    if (!layout || viewportWidth <= 0 || contentWidth <= 0) {
      return;
    }
    const center = layout.left + layout.width / 2;
    const maxScroll = Math.max(0, contentWidth - viewportWidth);
    const target = Math.max(0, Math.min(maxScroll, center - viewportWidth / 2));
    scrollRef.current?.scrollTo({ x: target, animated: true });
  }, [selectedGame, layouts, viewportWidth, contentWidth]);

  return (
    <View style={styles.gameTabBar}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={onBarLayout}
        onContentSizeChange={onContentSizeChange}
        contentContainerStyle={styles.gameTabBarContent}
      >
        {games.map((item) => {
          const gameId = String(item.id);
          return (
            <View key={gameId} onLayout={(event) => onTabLayout(gameId, event)}>
              <GameTab
                gameId={gameId}
                label={item.name}
                iconUrl={item.iconUrl}
                active={selectedGame === gameId}
                onSelect={onSelect}
              />
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
});

type FilterPillOption = {
  key: string;
  label: string;
  selected: boolean;
  onPress: () => void;
};

/** pill 选项按每行 3 个切行（设计稿右侧选项区为 3 列等分） */
function chunkFilterOptions(options: FilterPillOption[]): FilterPillOption[][] {
  const rows: FilterPillOption[][] = [];
  for (let i = 0; i < options.length; i += 3) {
    rows.push(options.slice(i, i + 3));
  }
  return rows;
}

/** 聚合筛选面板右侧选项 pill 行：3 列等分，选中红字浅红底；collapsed 时只展示前两行 */
function FilterPillRow({
  options,
  collapsed,
}: {
  options: FilterPillOption[];
  collapsed?: boolean;
}) {
  const visibleOptions = collapsed
    ? options.slice(0, FILTER_PILL_COLLAPSED_COUNT)
    : options;
  return (
    <>
      {chunkFilterOptions(visibleOptions).map((row, rowIndex) => (
        <View key={rowIndex} style={styles.filterPillRow}>
          {row.map((option) => (
            <Pressable
              key={option.key}
              accessibilityRole="radio"
              accessibilityState={{ selected: option.selected }}
              style={[
                styles.filterPill,
                option.selected && styles.filterPillSelected,
              ]}
              onPress={option.onPress}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.filterPillText,
                  option.selected && styles.filterPillTextSelected,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </>
  );
}

/** 模式/等级/标签选项过多时的「展开收起」按钮（箭头随展开状态旋转） */
function FilterExpandToggle({
  expanded,
  onToggle,
}: {
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={expanded ? "收起" : "展开"}
      style={styles.filterExpandToggle}
      onPress={onToggle}
    >
      <Text style={styles.filterExpandToggleText}>
        {expanded ? "收起" : "展开"}
      </Text>
      <Image
        accessibilityIgnoresInvertColors
        source={filterExpandArrowIcon}
        style={[
          styles.filterExpandToggleIcon,
          expanded && styles.filterExpandToggleIconUp,
        ]}
      />
    </Pressable>
  );
}

type FilterSheetSectionsProps = {
  sexOptions: FilterPillOption[];
  statusOptions: FilterPillOption[];
  priceOptions: FilterPillOption[];
  modeOptions: FilterPillOption[];
  levelOptions: FilterPillOption[];
  tagOptions: FilterPillOption[];
  expandedSections: Record<string, boolean>;
  levelHint: string | null;
  onToggleSection: (key: "mode" | "level" | "tag") => void;
  sectionsScrollRef: { current: ScrollView | null };
  sectionLayoutsRef: { current: Record<string, number> };
  onSectionsScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
};

/** 聚合筛选面板右侧选项区：选项数组/回调引用稳定时整块 memo，左栏高亮切换不重排 pill 行 */
const FilterSheetSections = memo(function FilterSheetSections({
  sexOptions,
  statusOptions,
  priceOptions,
  modeOptions,
  levelOptions,
  tagOptions,
  expandedSections,
  levelHint,
  onToggleSection,
  sectionsScrollRef,
  sectionLayoutsRef,
  onSectionsScroll,
}: FilterSheetSectionsProps) {
  return (
    <ScrollView
      ref={sectionsScrollRef}
      showsVerticalScrollIndicator={false}
      style={styles.filterSheetSections}
      contentContainerStyle={styles.filterSheetSectionsContent}
      scrollEventThrottle={16}
      onScroll={onSectionsScroll}
    >
      <View
        style={styles.filterSection}
        onLayout={(event) => {
          sectionLayoutsRef.current.gender = event.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.filterSectionTitle}>性别</Text>
        <FilterPillRow options={sexOptions} />
      </View>
      <View
        style={styles.filterSection}
        onLayout={(event) => {
          sectionLayoutsRef.current.status = event.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.filterSectionTitle}>状态</Text>
        <FilterPillRow options={statusOptions} />
      </View>
      <View
        style={styles.filterSection}
        onLayout={(event) => {
          sectionLayoutsRef.current.price = event.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.filterSectionTitle}>价格</Text>
        <FilterPillRow options={priceOptions} />
      </View>
      <View
        style={styles.filterSection}
        onLayout={(event) => {
          sectionLayoutsRef.current.mode = event.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.filterSectionTitle}>模式</Text>
        <FilterPillRow
          options={modeOptions}
          collapsed={
            modeOptions.length > FILTER_PILL_COLLAPSED_COUNT &&
            !expandedSections.mode
          }
        />
        {modeOptions.length > FILTER_PILL_COLLAPSED_COUNT ? (
          <FilterExpandToggle
            expanded={Boolean(expandedSections.mode)}
            onToggle={() => onToggleSection("mode")}
          />
        ) : null}
      </View>
      <View
        style={styles.filterSection}
        onLayout={(event) => {
          sectionLayoutsRef.current.level = event.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.filterSectionTitle}>等级</Text>
        {levelHint ? (
          <Text style={styles.filterSheetHint}>{levelHint}</Text>
        ) : (
          <>
            <FilterPillRow
              options={levelOptions}
              collapsed={
                levelOptions.length > FILTER_PILL_COLLAPSED_COUNT &&
                !expandedSections.level
              }
            />
            {levelOptions.length > FILTER_PILL_COLLAPSED_COUNT ? (
              <FilterExpandToggle
                expanded={Boolean(expandedSections.level)}
                onToggle={() => onToggleSection("level")}
              />
            ) : null}
          </>
        )}
      </View>
      <View
        style={styles.filterSection}
        onLayout={(event) => {
          sectionLayoutsRef.current.tag = event.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.filterSectionTitle}>标签</Text>
        <FilterPillRow
          options={tagOptions}
          collapsed={
            tagOptions.length > FILTER_PILL_COLLAPSED_COUNT &&
            !expandedSections.tag
          }
        />
        {tagOptions.length > FILTER_PILL_COLLAPSED_COUNT ? (
          <FilterExpandToggle
            expanded={Boolean(expandedSections.tag)}
            onToggle={() => onToggleSection("tag")}
          />
        ) : null}
      </View>
    </ScrollView>
  );
});

/** 成员卡片分割线：原卡片内绝对定位分割线改为列表分隔符 */
function MemberCardSeparator() {
  return <View style={styles.memberSeparator} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.white },
  background: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    width: "100%",
  },
  // 导航栏（叠加在背景图上）
  nav: {
    // 导航行内容高度 44（设计稿），加上状态栏高度由动态 style 传入
    height: NAV_BAR_CONTENT_HEIGHT,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
  },
  navActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  // 右上角图标按钮占位框 32×24（图标本身仍 24×24 居中）
  navActionButton: {
    width: 32,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  // 客服图标相对搜索图标视觉下移 1pt，对齐设计稿
  navActionCustomer: {
    marginTop: 1,
  },
  // 右上角「更多」下拉菜单：白底圆角浮层，锚定在三点图标正下方
  moreMenu: {
    position: "absolute",
    zIndex: 20,
    minWidth: 136,
    borderRadius: 12,
    backgroundColor: COLORS.white,
    paddingVertical: 6,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  moreMenuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  moreMenuItemPressed: {
    backgroundColor: COLORS.railBg,
  },
  moreMenuItemText: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  // 俱乐部信息区
  infoSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
  },
  infoMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  clubLogo: {
    width: 56,
    height: 56,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: COLORS.white60,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
  },
  clubCopy: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  clubTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  clubName: {
    flexShrink: 1,
    color: COLORS.white,
    fontFamily: SYSTEM_FONT,
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 28,
  },
  clubTag: {
    height: 17,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.brandLight,
    borderRadius: 3,
  },
  clubTagText: {
    color: COLORS.white,
    fontFamily: SYSTEM_FONT,
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 13,
    includeFontPadding: false,
  },
  clubMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  clubMetaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  clubMetaLabel: {
    color: COLORS.white60,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
  },
  clubMetaValue: {
    color: COLORS.white,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
  },
  introBlock: {
    position: "relative",
    paddingRight: 30,
  },
  introText: {
    color: COLORS.white60,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 20,
    fontWeight: "400",
  },
  // 隐藏测量层：绝对定位脱离布局流，不影响可见简介的排版；
  // 绝对定位不受父级 paddingRight 约束，需手动补 30 与可见文本等宽，否则行数会算少
  introTextMeasure: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 30,
    opacity: 0,
  },
  introToggle: {
    position: "absolute",
    right: 0,
    bottom: 3,
    width: 20,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 4,
  },
  introToggleIcon: {
    width: 20,
    height: 16,
  },
  introToggleIconExpanded: {
    transform: [{ rotate: "180deg" }],
  },
  // L1 菜单（大神陪玩 / 频道大厅，设计稿 2931-109592）
  mainTabBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  mainTab: {
    alignItems: "center",
    paddingVertical: 4,
  },
  mainTabText: {
    color: COLORS.textSecondary,
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  mainTabTextActive: {
    color: COLORS.textDark,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "bold",
  },
  // 指示条包裹层：绝对定位铺满 tab 底部并水平居中红条，不占布局空间
  mainTabIndicatorWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
  },
  mainTabIndicator: {
    width: 12,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLORS.brand,
  },
  // 游戏筛选 pill 行
  gameTabBar: {
    flexGrow: 0,
  },
  gameTabBarContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  // 常驻 1px 透明边框，选中态切换边框色时不产生 2px 尺寸跳动
  gameTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: COLORS.gameTabBg,
  },
  gameTabActive: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.gameTabActiveBg,
  },
  gameTabIcon: {
    width: 16,
    height: 16,
    borderRadius: 3,
    overflow: "hidden",
  },
  gameTabIconImage: {
    width: 16,
    height: 16,
    borderRadius: 3,
  },
  gameTabIconFallback: {
    width: 16,
    height: 16,
    borderRadius: 3,
    backgroundColor: "#D9D9D9",
  },
  gameTabText: {
    flexShrink: 0,
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
  },
  // 成员列表面板（白色圆角容器，L1 菜单与筛选栏固定在面板顶部不随列表滚动）
  listWrap: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: "hidden",
  },
  // 成员 pager：一页一个游戏的成员列表
  memberPager: { flex: 1 },
  memberPane: { flex: 1 },
  listScroll: { flex: 1 },
  listContent: { minHeight: "100%" },
  // 固定筛选栏：左侧俱乐部标签 chips 横向滚动 + 右侧筛选展开按钮（设计稿 98-62854）
  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 12,
  },
  filterTagScroll: { flex: 1 },
  filterTagRow: {
    alignItems: "center",
    gap: 8,
  },
  filterTagChip: {
    height: 24,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: COLORS.chipBg,
  },
  filterTagChipSelected: { backgroundColor: COLORS.gold },
  filterTagText: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "400",
  },
  filterTagTextSelected: { fontWeight: "500" },
  filterExpandButton: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  filterExpandIcon: { width: 20, height: 20 },
  // 筛选底部弹窗（聚合面板，设计稿 581-63648）
  filterBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,.35)",
  },
  filterSheet: {
    height: "80%",
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: "hidden",
  },
  filterSheetHeader: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  filterSheetTitle: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 16,
    fontWeight: "500",
  },
  filterSheetClose: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  filterSheetCloseIcon: { width: 32, height: 32 },
  filterSheetBody: {
    flex: 1,
    flexDirection: "row",
  },
  // 左侧分类栏
  filterRail: {
    width: 80,
    backgroundColor: COLORS.railBg,
  },
  filterRailItem: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  filterRailItemActive: { backgroundColor: COLORS.white },
  filterRailText: {
    color: "#666666",
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "400",
  },
  filterRailTextActive: {
    color: COLORS.redAccent,
    fontWeight: "500",
  },
  // 右侧分区列表
  filterSheetSections: { flex: 1 },
  filterSheetSectionsContent: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 16,
  },
  filterSection: { gap: 8 },
  filterSectionTitle: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  filterPillRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterPill: {
    flex: 1,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
    backgroundColor: COLORS.pillBg,
    paddingHorizontal: 4,
  },
  filterPillSelected: { backgroundColor: COLORS.pillSelectedBg },
  filterPillText: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "400",
    textAlign: "center",
  },
  filterPillTextSelected: {
    color: COLORS.redAccent,
    fontWeight: "500",
  },
  filterExpandToggle: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
  },
  filterExpandToggleText: {
    color: "#999999",
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 17,
  },
  filterExpandToggleIcon: { width: 16, height: 16 },
  filterExpandToggleIconUp: { transform: [{ rotate: "180deg" }] },
  filterSheetHint: {
    paddingVertical: 8,
    color: COLORS.textTertiary,
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  // 底部操作区：重置（白底描边）+ 确定（品牌渐变撑满）
  filterSheetFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  filterResetButton: {
    height: 42,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.white,
  },
  filterResetButtonPressed: { opacity: 0.82 },
  filterResetButtonText: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
  },
  filterConfirmButton: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    overflow: "hidden",
  },
  filterConfirmGradient: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  filterConfirmButtonText: {
    color: COLORS.white,
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
  },
  memberEmpty: { alignSelf: "center", marginTop: 24 },
  // 成员卡片分隔符（对齐大神列表 hairline 分割线）
  memberSeparator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
    marginHorizontal: 16,
  },
  // 暂无价目表弹窗
  priceEmptyBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    backgroundColor: "rgba(12, 18, 28, .52)",
  },
  priceEmptyCard: {
    width: "100%",
    maxWidth: 340,
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 24,
    borderRadius: 20,
    backgroundColor: COLORS.white,
    shadowColor: "#101828",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 8,
  },
  priceEmptyClose: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: "#f6f7f9",
  },
  priceEmptyCloseText: {
    color: "#8d95a3",
    fontSize: 23,
    fontWeight: "300",
    lineHeight: 25,
  },
  priceEmptyIllustration: { width: 112, height: 112, marginBottom: 8 },
  priceEmptyTitle: {
    color: "#171a21",
    fontFamily: SYSTEM_FONT,
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "600",
  },
  priceEmptyHint: {
    marginTop: 6,
    color: "#8b929e",
    fontFamily: SYSTEM_FONT,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  priceEmptyButton: {
    width: "100%",
    height: 44,
    marginTop: 22,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    backgroundColor: COLORS.brand,
  },
  priceEmptyButtonPressed: { opacity: 0.82 },
  priceEmptyButtonText: {
    color: COLORS.white,
    fontFamily: SYSTEM_FONT,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
  },
  // 底部操作等宽：开通频道大厅时 3 个按钮、未开通时 4 个；文字统一 14 号不缩放，保证字号一致
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 8,
    paddingHorizontal: 16,
    backgroundColor: COLORS.white,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  bottomAction: {
    flex: 1,
    minWidth: 0,
    height: 42,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryAction: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  primaryAction: {
    backgroundColor: COLORS.brand,
  },
  bottomActionText: {
    color: COLORS.textDark,
    fontFamily: SYSTEM_FONT,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
  },
  primaryActionText: { color: COLORS.white },
});
