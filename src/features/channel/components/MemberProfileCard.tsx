import { UserPrettyNumber } from "@/shared/ui/UserPrettyNumber";
import { UserNickname } from "@/features/auth/UserNickname";
import type { AvatarFrame } from "@/types/avatar";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import Svg, { Circle, Path } from "react-native-svg";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RootSiblingParent } from "react-native-root-siblings";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Chat20Regular, PersonAdd20Regular, Person20Regular, ChevronLeft16Regular, ChevronRight16Regular } from "@fluentui/react-native-icons";

import { GiftWallEntry } from "@/features/gift/components/GiftWallEntry";
import { fetchProfileDetail, fetchProfileGameDetail } from "@/features/mine/api/profile.api";
import { getCardImageUrl } from "@/features/auth/card-image-url";
import { PropMaterialBackground } from "@/shared/ui/PropMaterialBackground";
import { useCardDarkTheme } from "@/features/auth/use-card-theme";
import type { ProfileDetail } from "@/features/mine/api/profile.types";
import {
  fetchUserFollowState,
  followUser,
  unfollowUser,
} from "@/features/mine/api/user-follow.api";
import { calculateAge } from "@/features/mine/profile-utils";
import { RoomCompanionOrderFlow, type RoomCompanionOrderData } from "@/features/mine/room-companion-order-flow";
import { showToast } from "@/shared/ui/app-toast";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { useAuthStore } from "@esports/auth";

import { channelRoomApi, type ChannelMicState, type ChannelRoomPermissions } from "../api/channel.api";


/** 性别图标：设计稿 semi-icons，fluentui 无对应样式故本地实现 */
function GenderIcon({ sex }: { sex?: number }) {
  if (sex !== 1 && sex !== 2) {
    return null;
  }
  const color = sex === 1 ? "#0095EE" : "#FF6EB4";
  return (
    <Svg width={10} height={10} viewBox="0 0 10 10" fill="none">
      {sex === 1 ? (
        <>
          <Circle cx={4} cy={6} r={3} stroke={color} strokeWidth={1.2} />
          <Path d="M6.2 3.8L9 1M9 1H6.6M9 1v2.4" stroke={color} strokeWidth={1.2} strokeLinecap="round" />
        </>
      ) : (
        <>
          <Circle cx={5} cy={3.6} r={2.8} stroke={color} strokeWidth={1.2} />
          <Path d="M5 6.4V9.3M3.4 7.9h3.2" stroke={color} strokeWidth={1.2} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}

export type MemberProfileCardMember = {
  userId: string;
  nickname?: string;
  avatar?: string;
  avatarFrame?: AvatarFrame | null;
  micId?: string;
  /** 房内岗位码（COMPANION=陪玩师 等）：下单入口只认陪玩师岗位 */
  roleCode?: string;
};

type MemberProfileCardProps = {
  /** 非 null 时显示弹窗（居中定位）；关闭退场期间保留内容 */
  member: MemberProfileCardMember | null;
  clubId?: string;
  roomId?: string;
  roomVersion?: string | number;
  /** 房内操作权限（后端 /rooms/permissions 实时口径）：canManageRoom 出踢出/强下麦，canMoveMembers 出移动 */
  permissions?: ChannelRoomPermissions | null;
  /** 大厅麦位实时快照：判定目标成员是否在麦（消息/发单入口点击不带 micId，须查此快照） */
  micState?: ChannelMicState | null;
  /** 麦位操作（复用大厅 operate，强制下麦用），由父级注入；operate 现返回操作后的最新快照，此处不消费 */
  operate?: (action: { type: string; micId?: string; userId?: string }) => Promise<unknown>;
  /** 点「移动」回调：父级先收起本卡，待退场结束后再拉起移动人员弹层（iOS 无法叠加两个原生 Modal） */
  onMove?: (member: MemberProfileCardMember) => void;
  onSendGift?: (member: MemberProfileCardMember) => void;
  /** 本卡退场动画结束后的回调：父级在此时挂下一个弹窗 */
  onExited?: () => void;
  onClose: () => void;
};

/** 管理操作按钮（踢出/移动/强制下麦）；disabled 时文字置灰且不可点击 */
function AdminActionButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={lightStyles.adminButton}>
      <Text style={[lightStyles.adminButtonText, disabled && lightStyles.adminButtonTextDisabled]}>{label}</Text>
    </Pressable>
  );
}

/**
 * 频道大厅成员信息卡（Figma 3308-142922 / 3308-143241 / 3308-143146、陪玩师卡 3262-124976）。
 * 屏幕居中弹窗；按视角出形态：
 * - 自己（坐位/在房人员点自己头像）：资料头部 + 礼物墙 + 主页，不出其他操作按钮
 * - 语聊接待（CLUB_SERVICE）：资料头部 + 礼物墙 + 主页，不出游戏列表与下单（接待不下单）
 * - 外部俱乐部陪玩（资料 clubId ≠ 房间 clubId）：资料头部 + 礼物墙 + 主页，其服务报价归属外部俱乐部，本房不可下单
 * - 有在售服务的成员（陪玩师/普通陪玩）：游戏列表 + 主页+下单（从房间选择游戏与服务）
 * - 管理员看成员：另出踢出/移动/强制下麦
 */
export function MemberProfileCard({ member, clubId, roomId, roomVersion, permissions, micState, operate, onMove, onSendGift, onExited, onClose }: MemberProfileCardProps) {
  const insets = useSafeAreaInsets();
  const [cardEntrance] = useState(() => new Animated.Value(0));
  const [adminConfirm, setAdminConfirm] = useState<{ type: "kick" | "down"; userId: string; nickname: string; micId?: string } | null>(null);
  const [orderData, setOrderData] = useState<RoomCompanionOrderData | null>(null);
  const pendingOrder = useRef<RoomCompanionOrderData | null>(null);
  const user = useAuthStore((state) => state.user);
  const [lastMember, setLastMember] = useState(member);
  // 渲染期同步：关闭退场/重新打开期间保留最后一次内容
  if (member && member !== lastMember) {
    setLastMember(member);
  }
  const current = member ?? lastMember;
  // 退场回调经 ref 读最新引用：iOS 在 Modal onDismiss（淡出完成）派发，避免闭包拿到旧回调
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    onExitedRef.current = onExited;
  }, [onExited]);
  // Android 无 Modal onDismiss 事件：Modal 卸载即退场完成，下一帧派发 onExited（与 iOS 时机对齐）
  useEffect(() => {
    if (Platform.OS === "ios" || member) {
      return;
    }
    const raf = requestAnimationFrame(handleCardDismissed);
    return () => cancelAnimationFrame(raf);
  }, [member]);
  // iOS 淡出完成后由 Modal onDismiss 触发本回调
  function handleCardDismissed() {
    setAdminConfirm(null);
    if (pendingOrder.current) {
      setOrderData(pendingOrder.current);
      pendingOrder.current = null;
    }
    onExitedRef.current?.();
  }

  const targetUserId = current?.userId ?? "";
  const active = Boolean(member);
  // 目标成员实时麦位（对齐 PC 端 ChannelMemberCard 的 mic.state.seats 查找）：
  // 席位点击带入的 micId 仅作兜底，消息/发单入口统一以麦位快照判定是否在麦
  const targetSeat = micState?.seats.find((seat) => String(seat.userId) === String(targetUserId));
  const targetMicId = targetSeat?.micId ?? current?.micId;
  // 权限以后端实时接口为准（会长/语聊接待为管理岗），不再用前端岗位集合判定
  const isAdmin = Boolean(permissions?.canManageRoom);
  const canMoveMembers = Boolean(permissions?.canMoveMembers);
  const isSelf = Boolean(current && user?.id && String(current.userId) === String(user.id));
  // 自己视角（点自己头像）：卡片保留礼物墙与主页入口，聊天/关注/下单/服务卡/管理操作全部不展示
  const selfView = isSelf;
  const showAdminRow = !isSelf && (isAdmin || canMoveMembers);

  // 成员公开资料（对齐 PC 端 POST /client/v1/companion/public/detail）
  const detailQuery = useQuery({
    queryKey: ["member-profile-detail", clubId, targetUserId],
    queryFn: ({ signal }) => fetchProfileDetail({ clubId, userId: targetUserId }, signal),
    enabled: active && Boolean(clubId && targetUserId),
    staleTime: 30_000,
  });
  const detail: ProfileDetail | undefined = detailQuery.data;
  const [cardSize, setCardSize] = useState({ width: 0, height: 0 });
  const [failedCardUri, setFailedCardUri] = useState<string | null>(null);
  const originalCardUri = detail?.appearance?.card?.coverUrl?.trim();
  const optimizedCardUri = cardSize.width > 0 && cardSize.height > 0 ? getCardImageUrl(originalCardUri, cardSize) : undefined;
  const cardUri = failedCardUri === optimizedCardUri ? originalCardUri : optimizedCardUri;
  const useDarkMemberCard = useCardDarkTheme(cardUri, active);
  const styles = useDarkMemberCard ? darkStyles : lightStyles;

  // 语聊接待不出游戏列表与下单：接待可能同时有陪玩资料与在售服务（资料接口照常返回 games），
  // 但产品上接待不下单，按房内岗位（CLUB_SERVICE）整段隐藏；其余成员按「有在售服务」出
  // 游戏列表+下单（对齐 Figma 陪玩师卡），不能用岗位判定陪玩师——陪玩师未必有 COMPANION 岗位条目
  const isReceptionist = current?.roleCode === "CLUB_SERVICE";
  // 外部俱乐部陪玩串房进来的：其服务报价归属他自己所在的俱乐部，本房间语境不可下单，
  // 游戏列表一并隐藏（等同普通成员仅主页）；profile 接口返回的 clubId 即陪玩所属俱乐部
  const isExternalCompanion = Boolean(detail?.clubId && clubId && String(detail.clubId) !== String(clubId));
  // 陪玩师判定：有在售游戏即视为陪玩师（PC 端 companion 标志的等价数据）
  const isCompanion = !isReceptionist && !isExternalCompanion && Boolean(detail && detail.games.length > 0);
  // 全部游戏的服务卡并发拉取（对齐 PC 端：汇总所有游戏技能卡，按价格升序，默认两列横滑看更多）
  const memberGames = detail?.games ?? [];
  const gameDetailQueries = useQueries({
    queries: memberGames.map((game) => ({
      queryKey: ["member-profile-game", clubId, targetUserId, game.gameId],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchProfileGameDetail({ clubId: String(clubId ?? ""), userId: targetUserId, gameId: String(game.gameId) }, signal),
      // 语聊接待/外部俱乐部陪玩不出服务卡，技能卡请求一并跳过
      enabled: Boolean(clubId && targetUserId && game.gameId) && !isReceptionist && !isExternalCompanion,
      staleTime: 30_000,
    })),
  });
  const serviceCards = useMemo(() => {
    return gameDetailQueries
      .flatMap((query, index) => {
        const game = memberGames[index];
        return (query.data?.skillCards ?? []).map((card) => ({
          ...card,
          gameName: game?.gameName || "",
          orderGameId: game?.gameId ?? Number(card.gameId),
          iconUrl: game?.iconUrl || "",
        }));
      })
      .sort((left, right) => left.price - right.price);
  }, [gameDetailQueries, memberGames]);

  // 关注状态（mini 按钮）
  const [followed, setFollowed] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const token = useAuthStore((state) => state.accessToken);
  useEffect(() => {
    if (!active || !targetUserId || isSelf || !token) {
      return;
    }
    let cancelled = false;
    fetchUserFollowState(targetUserId, token)
      .then((state) => {
        if (!cancelled) setFollowed(state.followed);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active, targetUserId, isSelf, token]);

  const [busy, setBusy] = useState(false);
  // 服务卡横滑轨道宽度：用于计算两列卡宽（单卡时铺满单列）
  const [servicesTrackWidth, setServicesTrackWidth] = useState(0);
  const [servicesOffset, setServicesOffset] = useState(0);
  const servicesRef = useRef<ScrollView>(null);

  function toggleFollow() {
    if (followBusy || !token) {
      return;
    }
    setFollowBusy(true);
    const request = followed ? unfollowUser(targetUserId, token) : followUser(targetUserId, token);
    request
      .then((state) => {
        setFollowed(state.followed);
        showToast(state.followed ? "关注成功" : "已取消关注");
      })
      .catch((cause: unknown) => {
        showToast(cause instanceof Error ? cause.message : "操作失败");
      })
      .finally(() => {
        setFollowBusy(false);
      });
  }

  function goProfile() {
    onClose();
    router.push({ pathname: "/profile", params: { userId: targetUserId, ...(clubId ? { clubId } : {}) } });
  }

  function goGiftWall() {
    onClose();
    router.push({ pathname: "/profile", params: { userId: targetUserId, initialTab: "gift", ...(clubId ? { clubId } : {}) } });
  }

  function goOrder() {
    if (!token) {
      onClose();
      router.push("/login");
      return;
    }
    if (gameDetailQueries.some((query) => query.isLoading)) {
      showToast("服务加载中，请稍后再试");
      return;
    }
    if (!detail || gameDetailQueries.some((query) => query.isError)) {
      showToast("服务加载失败，请稍后重试");
      return;
    }
    const choices = serviceCards.map((card) => ({ gameId: card.orderGameId, gameName: card.gameName, iconUrl: card.iconUrl, card }));
    if (!choices.length) {
      showToast("该陪玩师暂无可下单服务");
      return;
    }
    pendingOrder.current = { profile: detail, choices };
    onClose();
  }

  function goChat() {
    if (!current) {
      return;
    }
    onClose();
    router.push({
      pathname: "/chat/[id]",
      params: { id: String(current.userId), title: detail?.nickname || current.nickname || "用户聊天" },
    });
  }

  function forceDownMic() {
    if (!current || !operate || busy) {
      return;
    }
    if (!targetMicId) {
      showToast("该成员当前不在麦上");
      return;
    }
    setAdminConfirm({ type: "down", userId: current.userId, nickname: detail?.nickname || current.nickname || "该成员", micId: targetMicId });
  }

  function kickOutMember() {
    if (!current || busy) {
      return;
    }
    if (!token || !roomId || roomVersion == null) {
      showToast("房间信息不完整，请稍后重试");
      return;
    }
    setAdminConfirm({ type: "kick", userId: current.userId, nickname: detail?.nickname || current.nickname || "该成员" });
  }

  async function confirmAdminAction() {
    const action = adminConfirm;
    if (!action || busy) {
      return;
    }
    setAdminConfirm(null);
    setBusy(true);
    try {
      if (action.type === "kick") {
        if (!token || !roomId || roomVersion == null) {
          throw new Error("房间信息不完整，请稍后重试");
        }
        await channelRoomApi.kickOut(roomId, roomVersion, token, action.userId);
        showToast("已踢出该成员");
      } else {
        if (!operate || !action.micId) {
          throw new Error("该成员当前不在麦上");
        }
        const result = await operate({ type: "KICK", micId: action.micId, userId: action.userId });
        if (!result) {
          throw new Error("强制下麦失败，请稍后重试");
        }
        showToast("已强制下麦");
      }
      onClose();
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  function moveMember() {
    const target = current;
    if (!target || !onMove) {
      return;
    }
    // 带上实时资料交给父级：先收本卡，退场结束后拉起移动人员弹层（对齐 Figma 3322-20886 流程）
    onMove({ userId: target.userId, nickname: detail?.nickname || target.nickname, avatar: detail?.headImage || target.avatar, avatarFrame: target.avatarFrame });
  }

  const visible = Boolean(member) && Boolean(current);
  const nickname = detail?.nickname || current?.nickname || `用户${current?.userId ?? ""}`;
  const age = detail?.birth ? calculateAge(detail.birth) : "";
  const avatar = detail?.headImage || current?.avatar;

  return (
    <>
    <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={() => { if (adminConfirm) { setAdminConfirm(null); } else { onClose(); } }} onDismiss={handleCardDismissed} onShow={() => { cardEntrance.setValue(0); Animated.timing(cardEntrance, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }}>
      <RootSiblingParent>
        <View style={styles.backdrop}>
          <Pressable accessibilityLabel="关闭成员信息" style={StyleSheet.absoluteFill} onPress={onClose} />
          {/* 底部对齐（设计稿 3308-142922：卡片底边贴房间底部操作栏上方）：bottom 间距 = 安全区 + 操作栏高（12 顶距 + 36 按钮） */}
          <View style={[styles.centerWrap, { paddingBottom: insets.bottom + 48 }]} pointerEvents="box-none">
            <Animated.View onLayout={({ nativeEvent }) => { const { width, height } = nativeEvent.layout; setCardSize((previous) => previous.width === width && previous.height === height ? previous : { width, height }); }} style={[styles.card, styles.cardWidth, showAdminRow && styles.cardWithAdminRow, detail?.appearance?.card && { backgroundColor: "transparent" }, { opacity: cardEntrance, transform: [{ translateY: cardEntrance.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
              <PropMaterialBackground key={`${detail?.appearance?.card?.animationUrl ?? ""}:${cardUri ?? ""}`} material={detail?.appearance?.card ? { ...detail.appearance.card, coverUrl: cardUri } : undefined} onError={() => { if (optimizedCardUri && optimizedCardUri !== originalCardUri) { setFailedCardUri(optimizedCardUri); } }} style={{ borderRadius: useDarkMemberCard ? 32 : 12 }} />
              {/* 头部：头像/昵称/性别年龄/ID/签名，右上角悬浮聊天+关注 */}
              <View style={styles.header}>
                <View style={styles.hoverRow}>
                  {!selfView ? (
                    <>
                      <Pressable accessibilityRole="button" accessibilityLabel="聊天" onPress={goChat} style={styles.miniButton}>
                        <Chat20Regular color={useDarkMemberCard ? "#FFFFFF" : "#0D0D0F"} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={followed ? "取消关注" : "关注"}
                        disabled={followBusy}
                        onPress={toggleFollow}
                        style={styles.miniButton}
                      >
                        {followBusy ? <ActivityIndicator size="small" color={useDarkMemberCard ? "#FFFFFF" : "#0D0D0F"} /> : followed ? <Person20Regular color={useDarkMemberCard ? "#FFFFFF" : "#0D0D0F"} /> : <PersonAdd20Regular color={useDarkMemberCard ? "#FFFFFF" : "#0D0D0F"} />}
                      </Pressable>
                    </>
                  ) : null}
                </View>
                {avatar ? <UserAvatar userId={targetUserId} frame={detail?.appearance === null ? null : detail?.appearance?.avatarFrame !== undefined ? detail.appearance.avatarFrame : current?.avatarFrame} source={{ uri: avatar }} size={72} imageStyle={styles.avatar} /> : <View style={[styles.avatar, styles.avatarFallback]}><Text style={styles.avatarFallbackText}>{nickname.slice(0, 1)}</Text></View>}
                <UserNickname userId={targetUserId} numberOfLines={1} style={styles.nickname}>{nickname}</UserNickname>
                <View style={styles.metaRow}>
                  {detail?.sex ? <GenderIcon sex={detail.sex} /> : null}
                  {age ? <Text style={styles.ageText}>{age}</Text> : null}
                  {detail?.sex && age ? <View style={styles.metaDivider} /> : null}
                  {detail?.prettyNo != null ? <UserPrettyNumber value={detail.prettyNo} /> : <Text style={styles.idText}>ID {detail?.userId ?? current?.userId}</Text>}
                </View>
                <SessionUserBadges userId={targetUserId} badges={detail?.appearance?.badges} />
                {detail?.signature ? (
                  <Text numberOfLines={2} style={styles.signature}>{detail.signature}</Text>
                ) : null}
              </View>

              <View style={styles.memberContent}>
                <View style={styles.giftWallRow}>
                  <GiftWallEntry userId={targetUserId} active={active} onPress={goGiftWall} dark={useDarkMemberCard} />
                </View>
                {/* 服务卡区：全部游戏的技能卡按价格升序，默认两列、可右滑查看更多；单卡时单列铺满；自己/语聊接待/外部陪玩视角不展示 */}
                {!selfView && !isReceptionist && !isExternalCompanion && serviceCards.length > 0 ? (
                  <View style={styles.servicesRow}>
                    <ScrollView
                      key={targetUserId}
                      ref={servicesRef}
                      horizontal
                      style={styles.servicesViewport}
                      nestedScrollEnabled
                      showsHorizontalScrollIndicator={false}
                      onLayout={(event) => setServicesTrackWidth(event.nativeEvent.layout.width)}
                      onScroll={(event) => setServicesOffset(event.nativeEvent.contentOffset.x)}
                      scrollEventThrottle={32}
                      contentContainerStyle={styles.servicesTrack}
                    >
                      {serviceCards.map((card) => {
                        const label = [card.modeName, card.levelName].filter(Boolean).join("-") || "服务";
                        return (
                          <View
                            key={`${card.companionServiceId ?? `${card.gameModeId}-${card.gameLevelId}`}`}
                            style={[styles.serviceCard, { width: servicesTrackWidth > 0 ? (serviceCards.length === 1 ? servicesTrackWidth : (servicesTrackWidth - 8) / 2) : undefined, minWidth: servicesTrackWidth > 0 ? undefined : 140 }]}
                          >
                            <View style={styles.serviceGameRow}>
                              {card.iconUrl ? <Image source={{ uri: card.iconUrl }} style={styles.serviceLogo} contentFit="cover" /> : null}
                              <Text numberOfLines={1} style={styles.serviceGameName}>{card.gameName}</Text>
                            </View>
                            <View style={styles.servicePriceRow}>
                              <Text numberOfLines={1} ellipsizeMode="tail" style={styles.serviceLabel}>{label}</Text>
                              <Text style={styles.servicePriceText}>{card.price}</Text>
                            </View>
                          </View>
                        );
                      })}
                    </ScrollView>
                    {serviceCards.length > 2 && servicesTrackWidth > 0 && servicesOffset > 2 ? <Pressable accessibilityRole="button" accessibilityLabel="查看上一个服务" onPress={() => servicesRef.current?.scrollTo({ x: Math.max(0, servicesOffset - (servicesTrackWidth + 8) / 2), animated: true })} style={[styles.serviceArrow, styles.serviceArrowLeft]}><ChevronLeft16Regular color="#656566" /></Pressable> : null}
                    {serviceCards.length > 2 && servicesTrackWidth > 0 && servicesOffset < (serviceCards.length - 2) * (servicesTrackWidth + 8) / 2 - 2 ? <Pressable accessibilityRole="button" accessibilityLabel="查看更多服务" onPress={() => servicesRef.current?.scrollTo({ x: Math.min((serviceCards.length - 2) * (servicesTrackWidth + 8) / 2, servicesOffset + (servicesTrackWidth + 8) / 2), animated: true })} style={[styles.serviceArrow, styles.serviceArrowRight]}><ChevronRight16Regular color="#656566" /></Pressable> : null}
                  </View>
                ) : null}
              </View>

              {/* 主操作区：有在售服务（陪玩师/普通陪玩）显示主页+下单；自己/语聊接待/其他仅主页 */}
              <View style={styles.actionRow}>
                <Pressable accessibilityRole="button" accessibilityLabel="主页" onPress={goProfile} style={[styles.actionButton, styles.homeButton]}>
                  <Text style={styles.homeButtonText}>主页</Text>
                </Pressable>
                {!isSelf && member && onSendGift ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="送礼" onPress={() => onSendGift(member)} style={[styles.actionButton, styles.orderButton]}>
                    <Text style={styles.orderButtonText}>送礼</Text>
                  </Pressable>
                ) : null}
                {!selfView && isCompanion ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="下单" onPress={goOrder} style={[styles.actionButton, styles.orderButton]}>
                    <Text style={styles.orderButtonText}>下单</Text>
                  </Pressable>
                ) : null}
              </View>

              {/* 管理操作区：踢出/强下麦按房间管理权，移动按移动权，均以后端实时权限为准 */}
              {showAdminRow ? (
                <View style={styles.adminRow}>
                  {isAdmin ? <AdminActionButton label="踢出" onPress={kickOutMember} /> : null}
                  {isAdmin && canMoveMembers ? <View style={styles.adminDivider} /> : null}
                  {canMoveMembers ? <AdminActionButton label="移动" onPress={moveMember} /> : null}
                  {isAdmin && canMoveMembers ? <View style={styles.adminDivider} /> : null}
                  {/* 强制下麦：目标未上麦时置灰不可点（对齐需求，PC 端为隐藏按钮） */}
                  {isAdmin ? <AdminActionButton label="强制下麦" disabled={!targetMicId} onPress={forceDownMic} /> : null}
                </View>
              ) : null}

              {busy || detailQuery.isLoading ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color="#FE1F4C" />
                </View>
              ) : null}
            </Animated.View>
          </View>
        </View>
        <AppPrompt
          inline
          visible={Boolean(adminConfirm) && visible}
          title={adminConfirm?.type === "down" ? "强制下麦" : "踢出成员"}
          message={adminConfirm?.type === "down" ? `确认将 ${adminConfirm.nickname} 踢下麦？对方仍可收听并重新排队。` : "确定将该成员踢出房间吗？"}
          cancelText="取消"
          confirmText={adminConfirm?.type === "down" ? "强制下麦" : "确认踢出"}
          onCancel={() => setAdminConfirm(null)}
          onConfirm={confirmAdminAction}
        />
      </RootSiblingParent>
    </Modal>
    {orderData ? <RoomCompanionOrderFlow data={orderData} token={token} buyerUserId={Number(user?.id) || 0} onClose={() => setOrderData(null)} /> : null}
    </>
  );
}

const lightStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  // 底部对齐：卡片锚在房间底部操作栏上方（间距由容器 paddingBottom 按 insets+48 注入）
  centerWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: 16,
  },
  card: {
    maxWidth: 430,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    // 设计稿卡片根容器 gap 16：签名/服务卡/按钮区/管理行之间的统一间距
    gap: 16,
    paddingTop: 24,
    paddingBottom: 24,
  },
  /** 设计稿管理员版卡片 padding "24px 0 0"：底部间距由管理行自身 padding 8 提供 */
  cardWithAdminRow: {
    paddingBottom: 0,
  },
  cardWidth: {
    width: "100%",
  },
  header: {
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 8,
  },
  hoverRow: {
    position: "absolute",
    top: -12,
    right: 12,
    flexDirection: "row",
    gap: 8,
    zIndex: 2,
  },
  miniButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: "#CACACC",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  miniButtonText: {
    color: "#0D0D0F",
    fontSize: 11,
    lineHeight: 16,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  avatarFallback: {
    backgroundColor: "#4D88FF",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "500",
  },
  nickname: {
    color: "#0D0D0F",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  ageText: {
    color: "#0095EE",
    fontSize: 12,
    lineHeight: 18,
  },
  metaDivider: {
    width: StyleSheet.hairlineWidth,
    height: 14,
    backgroundColor: "#E9E9EB",
  },
  idText: {
    color: "#656566",
    fontSize: 12,
    lineHeight: 18,
  },
  signature: {
    color: "#656566",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "left",
    alignSelf: "stretch",
  },
  memberContent: {
    gap: 8,
  },
  giftWallRow: {
    paddingHorizontal: 16,
  },
  servicesRow: {
    paddingHorizontal: 16,
  },
  servicesViewport: { width: "100%", flexGrow: 0, flexShrink: 1 },
  serviceArrow: { position: "absolute", top: "50%", marginTop: -16, width: 16, height: 32, alignItems: "center", justifyContent: "center" },
  serviceArrowLeft: { left: 0 },
  serviceArrowRight: { right: 0 },
  servicesTrack: {
    flexDirection: "row",
    gap: 8,
  },
  serviceCard: {
    backgroundColor: "rgba(0,0,0,0.05)",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 4,
    flexShrink: 0,
  },
  serviceGameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  serviceLogo: {
    width: 16,
    height: 16,
    borderRadius: 2,
  },
  serviceGameName: {
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
    flexShrink: 1,
  },
  servicePriceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minWidth: 0,
  },
  serviceLabel: {
    color: "#656566",
    fontSize: 12,
    lineHeight: 18,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  servicePriceText: {
    color: "#FE1F4C",
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "600",
    flexShrink: 0,
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
  },
  actionButton: {
    flex: 1,
    height: 36,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  homeButton: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E9E9EB",
  },
  homeButtonText: {
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  orderButton: {
    backgroundColor: "#FE1F4C",
  },
  orderButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  adminRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E9E9EB",
  },
  adminButton: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  adminButtonText: {
    color: "#FE1F4C",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  adminButtonTextDisabled: {
    color: "#979799",
  },
  adminDivider: {
    width: StyleSheet.hairlineWidth,
    height: 15,
    backgroundColor: "#E9E9EB",
  },
  loadingRow: {
    alignItems: "center",
    paddingVertical: 8,
  },
});

// 保留浅色皮肤，调整此开关即可恢复。
const darkStyles = StyleSheet.create({
  ...lightStyles,
  card: { ...lightStyles.card, backgroundColor: "#252525", borderRadius: 32 },
  nickname: { ...lightStyles.nickname, color: "#FFFFFF" },
  idText: { ...lightStyles.idText, color: "rgba(255,255,255,0.54)" },
  signature: { ...lightStyles.signature, color: "rgba(255,255,255,0.6)" },
  metaDivider: { ...lightStyles.metaDivider, backgroundColor: "rgba(255,255,255,0.15)" },
  miniButton: { ...lightStyles.miniButton, width: 40, height: 40, borderRadius: 20, paddingHorizontal: 0, backgroundColor: "#333333", borderColor: "#333333" },
  miniButtonText: { ...lightStyles.miniButtonText, color: "#FFFFFF" },
  serviceCard: { ...lightStyles.serviceCard, backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 16 },
  serviceGameName: { ...lightStyles.serviceGameName, color: "#FFFFFF" },
  serviceLabel: { ...lightStyles.serviceLabel, color: "rgba(255,255,255,0.54)" },
  homeButton: { ...lightStyles.homeButton, backgroundColor: "#333333", borderColor: "#333333" },
  homeButtonText: { ...lightStyles.homeButtonText, color: "#FFFFFF" },
  adminRow: { ...lightStyles.adminRow, borderTopColor: "rgba(255,255,255,0.15)" },
  adminDivider: { ...lightStyles.adminDivider, backgroundColor: "rgba(255,255,255,0.15)" },
});
