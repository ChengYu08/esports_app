import { UserPrettyNumber } from "@/shared/ui/UserPrettyNumber";
import { UserNickname } from "@/features/auth/UserNickname";
import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { useAuthStore } from "@esports/auth";
import { Chat20Regular, PersonAdd20Regular, Person20Regular, Dismiss16Regular } from "@fluentui/react-native-icons";
import { useMutation, useQueries } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  InteractionManager,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fetchProfileGameDetail } from "@/features/mine/api/profile.api";
import type { ProfileSkillCard } from "@/features/mine/api/profile.types";
import { CompanionOrderSheet } from "@/features/mine/components/CompanionOrderSheet";
import type { PendingCompanionPayment } from "@/features/mine/api/companion-order.api";
import { StarPaymentSheet } from "@/features/mine/components/StarPaymentSheet";
import { useProfileDetail } from "@/features/mine/hooks/use-profile-data";
import { GiftWallEntry } from "@/features/gift/components/GiftWallEntry";
import { getCardImageUrl } from "@/features/auth/card-image-url";
import { getRoomMemberCardFrame, RoomMemberCardArtwork } from "@/shared/ui/RoomMemberCardArtwork";
import { resolvePropMaterial } from "@/shared/prop-material";
import { useCardDarkTheme } from "@/features/auth/use-card-theme";
import {
  useToggleUserFollow,
  useUserFollowState,
} from "@/features/mine/hooks/use-user-follow";
import { afterOrderPaidOpenChat } from "@/features/order/notify-order-paid";
import { invalidateOrderQueries } from "@/features/order/order-query";
import { requireLogin } from "@/shared/navigation/require-login";
import { showToast } from "@/shared/ui/app-toast";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { CachedImage } from "@/shared/ui/CachedImage";
import { canKickVoiceRoomMember, getMemberAge } from "../member-profile";
import { voiceRoomApi } from "../voice-room.api";
import type { VoiceRoomDetail, VoiceRoomMember } from "../voice-room.types";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const femaleIcon = require("../../../../assets/svgs/gender-female.svg");
const maleIcon = require("../../../../assets/svgs/gender-male.svg");
const idIcon = require("../../../../assets/svgs/member-id.svg");
const gameFallbackIcon = require("../../../../assets/svgs/game.svg");

type OrderTarget = {
  card: ProfileSkillCard;
  gameName: string;
  gameId: number;
  gameIconUrl?: string;
};

type ServiceListItem = OrderTarget;

type KickMemberParams = {
  roomId: string;
  roomVersion: string | number;
  userId: string;
  token: string;
};

type MemberPromptState =
  | { type: "confirm"; params: KickMemberParams }
  | { type: "error"; title: string; message: string }
  | null;

type Props = {
  visible: boolean;
  member: VoiceRoomMember | null;
  room: VoiceRoomDetail | null;
  roomId?: string;
  /** 非空时「主页」/「下单」入口拦截（活动需求进行中限制唯一下单链路），点击仅提示不跳转 */
  orderEntryBlockedText?: string;
  onClose: () => void;
  onSendGift?: (userId: string) => void;
  onMemberKicked: (userId: string) => void;
};

export function VoiceRoomMemberSheet({
  visible,
  member,
  room,
  roomId,
  orderEntryBlockedText,
  onClose,
  onSendGift,
  onMemberKicked,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const token = useAuthStore((state) => state.accessToken);
  const viewer = useAuthStore((state) => state.user);
  const viewerId = viewer?.id == null ? undefined : String(viewer.id);
  const isSelf = member?.userId === viewerId;
  const profileQuery = useProfileDetail(
    member ? { userId: member.userId } : null,
    visible,
  );
  const profile = profileQuery.data;
  const [failedCardUri, setFailedCardUri] = useState<string | null>(null);
  const equippedCard = profile?.appearance?.card;
  const originalCardUri = equippedCard?.coverUrl?.trim();
  const optimizedCardUri = getCardImageUrl(originalCardUri);
  const cardUri = failedCardUri === optimizedCardUri ? originalCardUri : optimizedCardUri;
  const cardMaterialKey = resolvePropMaterial(equippedCard).key;
  const useDarkMemberCard = useCardDarkTheme(cardUri, visible);
  const styles = useDarkMemberCard ? darkStyles : lightStyles;
  const games = profile?.games ?? [];
  const clubId = profile?.clubId;
  const memberUserId = member?.userId;

  const gameDetailQueries = useQueries({
    queries: games.map((game) => ({
      queryKey: [
        "profile-game-detail",
        clubId == null ? "" : String(clubId),
        memberUserId ?? "",
        String(game.gameId),
      ],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchProfileGameDetail(
          {
            clubId: String(clubId),
            userId: memberUserId as string,
            gameId: String(game.gameId),
          },
          signal,
        ),
      enabled:
        visible && Boolean(clubId) && Boolean(memberUserId) && games.length > 0,
    })),
  });

  const [orderTarget, setOrderTarget] = useState<OrderTarget | null>(null);
  const [memberPrompt, setMemberPrompt] = useState<MemberPromptState>(null);
  // iOS：同一呈现链上同时挂两个原生 Modal，后挂的弹窗会因原生第二次 present 失败而卡死；
  // 下单/支付期间先收起成员弹窗（suspended），各自退场后再串行恢复
  const [suspended, setSuspended] = useState(false);
  const pendingOrderTargetRef = useRef<OrderTarget | null>(null);
  // 去充值导航离开当前屏：跳过 iOS 成员弹窗恢复，避免恢复后盖住充值页
  const rechargeRestoreSkipRef = useRef(false);
  useEffect(() => {
    if (visible) return;
    // 宿主整体关闭成员弹窗（含支付成功后经 onClose 关闭）：清挂起态，下次打开回到初始
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSuspended(false);
    setMemberPrompt(null);
    pendingOrderTargetRef.current = null;
    rechargeRestoreSkipRef.current = false;
  }, [visible]);
  const [paymentOrder, setPaymentOrder] = useState<PendingCompanionPayment | null>(null);
  const [paymentSheetVisible, setPaymentSheetVisible] = useState(false);
  const [profileBlockHeight, setProfileBlockHeight] = useState(0);

  const followQuery = useUserFollowState(
    isSelf || !visible ? undefined : member?.userId,
  );
  const toggleFollow = useToggleUserFollow();
  const kickMember = useMutation({
    mutationFn: (params: KickMemberParams) =>
      voiceRoomApi.kickMember(
        params.roomId,
        params.roomVersion,
        params.userId,
        params.token,
      ),
    onSuccess: (_, params) => onMemberKicked(params.userId),
    onError: (error) => {
      setMemberPrompt({
        type: "error",
        title: "踢出失败",
        message: error.message || "请稍后重试",
      });
    },
  });

  const serviceItems: ServiceListItem[] = [];
  if (!isSelf && Platform.OS !== "ios") {
    for (const query of gameDetailQueries) {
      const detail = query.data;
      if (!detail) continue;
      for (const card of detail.skillCards) {
        serviceItems.push({
          card,
          gameName: detail.gameName,
          gameId: detail.gameId,
          gameIconUrl: detail.iconUrl,
        });
      }
    }
  }

  if (!member) return null;

  const nickname = profile?.nickname || member.nickname;
  const avatar = (profile?.headImage || member.avatar)?.trim();
  const avatarSource = avatar
    ? { uri: avatar.startsWith("//") ? `https:${avatar}` : avatar }
    : defaultAvatar;
  const gender = profile?.sex ?? (isSelf ? viewer?.gender : undefined);
  const age = getMemberAge(profile?.birth);
  const signature =
    profile?.signature ||
    (isSelf ? viewer?.signature : "") ||
    "这个人很神秘，还没有填写简介";
  const canKick =
    Boolean(roomId && token) &&
    canKickVoiceRoomMember(room, viewerId, member.userId);
  const followed = Boolean(followQuery.data?.followed);
  const busy = kickMember.isPending || toggleFollow.isPending;

  function confirmKick() {
    if (!canKick || !member || !room || !roomId || !token || busy) {
      return;
    }
    setMemberPrompt({
      type: "confirm",
      params: {
        roomId,
        roomVersion: room.roomVersion,
        userId: member.userId,
        token,
      },
    });
  }

  async function handleFollow() {
    if (!member || !token || !viewerId || isSelf || busy) return;
    if (!followQuery.data) {
      void followQuery.refetch();
      return;
    }
    try {
      const state = await toggleFollow.mutateAsync({
        followUserId: member.userId,
        currentlyFollowed: followed,
        token,
        viewerUserId: viewerId,
      });
      showToast(state.followed ? "关注成功" : "已取消关注");
    } catch (error) {
      setMemberPrompt({
        type: "error",
        title: "操作失败",
        message: error instanceof Error ? error.message : "请稍后重试",
      });
    }
  }

  function handleOrder(item: ServiceListItem) {
    if (orderEntryBlockedText) {
      showToast(orderEntryBlockedText);
      return;
    }
    if (!requireLogin() || !profile) return;
    if (Platform.OS === "ios") {
      // 先收成员弹窗，退场完成后由 onExited 挂下单弹窗
      pendingOrderTargetRef.current = item;
      setSuspended(true);
      return;
    }
    setOrderTarget(item);
  }

  // 弹层最高占屏 85%；关闭 / 头像资料 / 底栏固定，仅服务列表滚动
  const sheetMaxHeight = height * 0.85;
  const cardFrame = cardMaterialKey ? getRoomMemberCardFrame(width, sheetMaxHeight) : null;
  const serviceListGap = 16;
  // 无列表时资料区与底栏间距 24；有列表时列表与底栏间距 16
  const actionsTopGap = serviceItems.length > 0 ? serviceListGap : 24;
  const actionsBlockHeight = actionsTopGap + 44 + insets.bottom + 16;
  const scrollMaxHeight = Math.max(
    80,
    sheetMaxHeight - profileBlockHeight - serviceListGap - actionsBlockHeight - (cardFrame ? 2 * cardFrame.inset : 0),
  );

  return (
    <>
      <BottomSheet
        visible={visible && !suspended}
        onClose={onClose}
        onExited={() => {
          // iOS：成员弹窗退场完成后串行挂下单弹窗
          const pending = pendingOrderTargetRef.current;
          if (!pending) return;
          pendingOrderTargetRef.current = null;
          setOrderTarget(pending);
        }}
        contentStyle={[styles.sheet, cardFrame && {
          width: cardFrame.width,
          alignSelf: "center",
          backgroundColor: "transparent",
          borderRadius: 0,
          overflow: "visible",
        }]}
        backdropStyle={styles.backdrop}
        overlay={
          <AppPrompt
            inline
            visible={memberPrompt !== null}
            title={
              memberPrompt?.type === "error" ? memberPrompt.title : "踢出用户"
            }
            message={
              memberPrompt?.type === "error"
                ? memberPrompt.message
                : `确定将“${nickname}”踢出开黑房？`
            }
            cancelText={memberPrompt?.type === "confirm" ? "取消" : undefined}
            confirmText={memberPrompt?.type === "confirm" ? "踢出" : undefined}
            onCancel={
              memberPrompt?.type === "confirm"
                ? () => {
                    setMemberPrompt(null);
                  }
                : undefined
            }
            onConfirm={() => {
              if (memberPrompt?.type === "confirm") {
                const params = memberPrompt.params;
                setMemberPrompt(null);
                kickMember.mutate(params);
                return;
              }
              setMemberPrompt(null);
            }}
          />
        }
      >
        <View style={[
          styles.sheetInner,
          { maxHeight: sheetMaxHeight },
          cardFrame && { minHeight: cardFrame.minHeight, padding: cardFrame.inset },
        ]}>
          {cardFrame && equippedCard ? (
            <RoomMemberCardArtwork
              key={JSON.stringify([memberUserId, cardMaterialKey, cardUri])}
              frame={cardFrame}
              material={{ ...equippedCard, coverUrl: cardUri }}
              fallbackColor={styles.sheet.backgroundColor}
              onError={() => {
                if (optimizedCardUri && optimizedCardUri !== originalCardUri) {
                  setFailedCardUri(optimizedCardUri);
                }
              }}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭用户资料"
            onPress={onClose}
            hitSlop={8}
            style={[styles.close, cardFrame && { top: styles.close.top + cardFrame.inset, right: styles.close.right + cardFrame.inset }]}
          >
            <View style={styles.closeIcon}>
              <Dismiss16Regular color={useDarkMemberCard ? "#FFFFFF" : "#161823"} width={16} height={16} />
            </View>
          </Pressable>

          <View
            style={styles.profileBlock}
            onLayout={(event) => {
              const next = event.nativeEvent.layout.height;
              setProfileBlockHeight((prev) =>
                Math.abs(prev - next) > 1 ? next : prev,
              );
            }}
          >
            <View style={styles.header}>
              {!isSelf ? <View style={styles.headerActions}>
                <Pressable accessibilityRole="button" accessibilityLabel="聊天" style={styles.headerAction} onPress={() => { onClose(); router.push({ pathname: "/chat/[id]", params: { id: member.userId, title: nickname } }); }}><Chat20Regular color={useDarkMemberCard ? "#FFFFFF" : "#161823"} /></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={followed ? "取消关注" : "关注用户"} disabled={!token || busy || followQuery.isFetching} style={styles.headerAction} onPress={handleFollow}>{toggleFollow.isPending || followQuery.isFetching ? <ActivityIndicator size="small" /> : followed ? <Person20Regular color={useDarkMemberCard ? "#FFFFFF" : "#161823"} /> : <PersonAdd20Regular color={useDarkMemberCard ? "#FFFFFF" : "#161823"} />}</Pressable>
              </View> : null}
              {!useDarkMemberCard && !cardFrame ? <><LinearGradient
                colors={["#FFEFF0", "#F5F4FF"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0.17 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={["rgba(255,255,255,0)", "#FFFFFF"]}
                locations={[0.6, 1]}
                style={StyleSheet.absoluteFill}
              /></> : null}
              <View style={styles.avatarShadow}>
                <UserAvatar userId={member.userId} frame={profile?.appearance?.avatarFrame} source={avatarSource} size={80} imageStyle={styles.avatar} accessibilityLabel={`${nickname}的头像`} />
              </View>
            </View>

            <View style={styles.info}>
              <UserNickname userId={member.userId} numberOfLines={2} style={styles.nickname}>{nickname}</UserNickname>
              <View style={styles.meta}>
                {gender === 1 || gender === 2 || age ? (
                  <View style={styles.metaItem}>
                    {gender === 1 || gender === 2 ? (
                      <Image
                        source={gender === 2 ? femaleIcon : maleIcon}
                        style={styles.genderIcon}
                      />
                    ) : null}
                    {age ? (
                      <Text
                        style={[styles.age, gender === 2 && styles.femaleAge]}
                      >
                        {age}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                <View
                  style={styles.metaItem}
                  accessibilityLabel={`用户 ID ${member.userId}`}
                >
                  {profile?.prettyNo != null ? <UserPrettyNumber value={profile.prettyNo} /> : <><Image source={idIcon} style={styles.idIcon} /><Text selectable style={styles.userId}>{member.userId}</Text></>}
                </View>
              </View>
              <SessionUserBadges userId={member.userId} badges={profile?.appearance?.badges} />
              <Pressable
                disabled={!profileQuery.isError}
                accessibilityRole={profileQuery.isError ? "button" : undefined}
                onPress={() => void profileQuery.refetch()}
                style={styles.signatureArea}
              >
                <Text style={styles.signature}>
                  {profileQuery.isPending
                    ? "资料加载中…"
                    : profileQuery.isError && !profile
                      ? "资料加载失败，点击重试"
                      : signature}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.wallRow}><GiftWallEntry userId={member.userId} active={visible} dark={useDarkMemberCard} onPress={() => { onClose(); router.push({ pathname: "/profile", params: { userId: member.userId, initialTab: "gift" } }); }} /></View>
          {serviceItems.length > 0 ? (
            <ScrollView
              horizontal
              bounces={false}
              showsHorizontalScrollIndicator={false}
              style={[styles.scroll, { maxHeight: scrollMaxHeight }]}
              contentContainerStyle={styles.scrollContent}
            >
              <View style={styles.serviceList}>
                {serviceItems.map((item) => (
                  <MemberServiceCard
                    key={`${item.card.companionServiceId}-${item.card.gameLevelId}`}
                    item={item}
                    dark={useDarkMemberCard}
                    onOrder={handleOrder}
                  />
                ))}
              </View>
            </ScrollView>
          ) : null}

          <View
            style={[
              styles.actions,
              cardFrame && { marginTop: "auto", backgroundColor: "transparent" },
              {
                paddingTop: actionsTopGap,
                paddingBottom: insets.bottom + 16,
              },
            ]}
          >
            {canKick ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="踢出用户"
                disabled={busy}
                onPress={confirmKick}
                style={[styles.button, busy && styles.disabled]}
              >
                {kickMember.isPending ? (
                  <ActivityIndicator color="#FE1F4C" />
                ) : (
                  <Text style={[styles.buttonText, styles.kickText]}>踢出</Text>
                )}
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="查看用户主页"
              disabled={busy}
              onPress={() => {
                // 活动需求进行中：主页内的技能卡下单入口被屏蔽，仅提示走「派单匹配中」
                if (orderEntryBlockedText) {
                  showToast(orderEntryBlockedText);
                  return;
                }
                onClose();
                router.push({
                  pathname: "/profile",
                  params: { userId: member.userId },
                });
              }}
              style={[styles.button, busy && styles.disabled]}
            >
              <Text style={styles.buttonText}>主页</Text>
            </Pressable>
            {!isSelf && onSendGift ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`送礼给${nickname}`}
                onPress={() => {
                  onClose();
                  onSendGift(member.userId);
                }}
                style={styles.button}
              >
                <Text style={[styles.buttonText, styles.kickText]}>送礼</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </BottomSheet>

      {orderTarget && profile ? (
        <CompanionOrderSheet
          card={orderTarget.card}
          profile={profile}
          gameName={orderTarget.gameName}
          context={{
            serviceUserId: profile.userId,
            clubId: profile.clubId,
            gameId: orderTarget.gameId,
            gameLevelId: orderTarget.card.gameLevelId,
            gameModeName: orderTarget.card.modeName,
            gameLevelName: orderTarget.card.levelName,
            buyerUserId: Number(viewer?.id) || 0,
          }}
          token={token}
          onClose={() => {
            setOrderTarget(null);
            if (Platform.OS === "ios") {
              // 下单弹窗卸载后的下一轮再恢复成员弹窗，避免与退场同帧竞争
              InteractionManager.runAfterInteractions(() => {
                setSuspended(false);
              });
            }
          }}
          onRealNameVerificationRequired={() =>
            router.push("/account-settings")
          }
          onOrderCreated={(order) => {
            setOrderTarget(null);
            setPaymentOrder(order);
            if (Platform.OS === "ios") {
              // 先卸载下单 Modal，下一轮再挂支付弹窗
              InteractionManager.runAfterInteractions(() => {
                setPaymentSheetVisible(true);
              });
              return;
            }
            setPaymentSheetVisible(true);
          }}
        />
      ) : null}
      {paymentOrder ? (
        <StarPaymentSheet
          order={paymentOrder}
          visible={paymentSheetVisible}
          token={token}
          onClose={() => {
            const orderId = paymentOrder.orderId;
            setPaymentSheetVisible(false);
            setPaymentOrder(null);
            invalidateOrderQueries(orderId);
            if (Platform.OS === "ios") {
              // 支付弹窗卸载后的下一轮再恢复成员弹窗；
              // 去充值导航离开当前屏时跳过恢复，避免成员弹窗盖住充值页
              InteractionManager.runAfterInteractions(() => {
                if (rechargeRestoreSkipRef.current) return;
                setSuspended(false);
              });
            }
          }}
          onGoRecharge={() => {
            rechargeRestoreSkipRef.current = true;
          }}
          onPaid={() => {
            const paidOrderId = paymentOrder.orderId;
            // 开黑房场景优先用成员 id，避免 profile 查询态抖动导致跳过发消息
            const companionUserId = String(profile?.userId || member.userId);
            const chatTitle =
              profile?.nickname || nickname || member.nickname || "用户聊天";
            const chatAvatar = profile?.headImage || member.avatar;
            const chatClubId = profile?.clubId;
            const accessToken = useAuthStore.getState().accessToken;
            pendingOrderTargetRef.current = null;
            setPaymentSheetVisible(false);
            setPaymentOrder(null);
            void invalidateOrderQueries(paidOrderId);
            void afterOrderPaidOpenChat({
              companionUserIds: [companionUserId],
              token: accessToken,
              chat: {
                id: companionUserId,
                title: chatTitle,
                avatar: chatAvatar || undefined,
                clubId: chatClubId ? String(chatClubId) : undefined,
              },
              beforeNavigate: onClose,
            });
          }}
        />
      ) : null}
    </>
  );
}

function MemberServiceCard({
  item,
  dark,
  onOrder,
}: {
  item: ServiceListItem;
  dark: boolean;
  onOrder: (item: ServiceListItem) => void;
}) {
  const styles = dark ? darkStyles : lightStyles;
  const { card, gameName, gameIconUrl } = item;
  return (
    <View style={styles.serviceCard}>
      <View style={styles.serviceCopy}>
        <View style={styles.serviceNameRow}>
          {gameIconUrl ? (
            <CachedImage
              source={{ uri: gameIconUrl }}
              style={styles.gameLogo}
            />
          ) : (
            <Image source={gameFallbackIcon} style={styles.gameLogo} />
          )}
          <View style={styles.serviceInfo}>
            <Text numberOfLines={1} style={styles.serviceGameTitle}>
              {gameName}
            </Text>
            <Text numberOfLines={1} style={styles.serviceName}>
              {`${card.modeName}-${card.levelName}`}
            </Text>
            <View style={styles.serviceMeta}>
              <Text style={styles.price}>{card.price}</Text>
              <Text style={styles.gameUnit}>钻石</Text>
              <Text numberOfLines={1} style={styles.metaText}>
                {`订单${card.orderCount}`}
              </Text>
              {card.goodRate !== null && card.goodRate !== undefined ? (
                <Text numberOfLines={1} style={styles.metaText}>
                  {`${card.goodRate}%好评`}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`下单 ${gameName} ${card.modeName} ${card.levelName}`}
        style={styles.orderButton}
        onPress={() => onOrder(item)}
      >
        <Text style={styles.orderText}>下单</Text>
      </Pressable>
    </View>
  );
}

const lightStyles = StyleSheet.create({
  headerActions: { position: "absolute", top: 12, right: 48, flexDirection: "row", gap: 8, zIndex: 3 },
  headerAction: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#F2F2F2", alignItems: "center", justifyContent: "center" },
  wallRow: { paddingHorizontal: 16, paddingTop: 16 },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  sheetInner: {
    position: "relative",
    width: "100%",
  },
  backdrop: { backgroundColor: "transparent" },
  profileBlock: {
    width: "100%",
  },
  scroll: {
    flexGrow: 0,
    width: "100%",
    marginTop: 16,
  },
  scrollContent: {
    flexGrow: 0,
    paddingHorizontal: 16,
  },
  header: {
    height: 160,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 24,
  },
  avatarShadow: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    backgroundColor: "#ECEBEF",
    shadowColor: "#000000",
    shadowOffset: { width: -5, height: -3 },
    shadowOpacity: 0.1,
    shadowRadius: 28,
    elevation: 5,
  },
  avatar: { width: 80, height: 80, borderRadius: 40 },
  close: {
    position: "absolute",
    right: 13,
    top: 12,
    zIndex: 2,
  },
  closeIcon: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
  },
  info: {
    width: "100%",
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 8,
  },
  nickname: {
    color: "#161823",
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "500",
    textAlign: "center",
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    minHeight: 18,
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 2 },
  genderIcon: { width: 12, height: 12 },
  age: { color: "#808080", fontSize: 12, fontWeight: "500", lineHeight: 18 },
  femaleAge: { color: "#FF4D70" },
  idIcon: { width: 14, height: 14 },
  userId: { color: "#808080", fontSize: 12, lineHeight: 18 },
  signatureArea: {
    width: "100%",
  },
  signature: {
    color: "rgba(22,24,35,0.6)",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  serviceList: {
    width: "100%",
    gap: 8,
    flexDirection: "row",
  },
  serviceCard: {
    minHeight: 67,
    padding: 12,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.05)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  serviceCopy: { flex: 1, minWidth: 0, gap: 6 },
  serviceNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginRight: 12,
  },
  gameLogo: { width: 64, height: 64, borderRadius: 4 },
  serviceInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 8,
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
  gameUnit: {
    fontSize: 11,
    fontWeight: "400",
    color: "#979799",
    lineHeight: 16,
    marginLeft: 2,
  },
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
  },
  orderText: {
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
    paddingHorizontal: 16,
    backgroundColor: "#FFFFFF",
  },
  button: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 11,
    borderRadius: 8,
    backgroundColor: "#F2F2F2",
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: "#0A0A0A",
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "500",
  },
  kickText: { color: "#FE1F4C" },
  followButton: { backgroundColor: "#FE1F4C" },
  followText: { color: "#FFFFFF" },
  followedButton: { backgroundColor: "#F2F2F2" },
  followedText: { color: "#0A0A0A" },
  disabled: { opacity: 0.55 },
});

// 保留浅色皮肤，调整此开关即可恢复。
const darkStyles = StyleSheet.create({
  ...lightStyles,
  sheet: { ...lightStyles.sheet, backgroundColor: "#252525", borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  header: { ...lightStyles.header, height: 112 },
  avatarShadow: { ...lightStyles.avatarShadow, borderColor: "#333333", backgroundColor: "#333333" },
  closeIcon: { ...lightStyles.closeIcon, backgroundColor: "#333333" },
  nickname: { ...lightStyles.nickname, color: "#FFFFFF", fontSize: 16 },
  userId: { ...lightStyles.userId, color: "rgba(255,255,255,0.54)" },
  age: { ...lightStyles.age, color: "rgba(255,255,255,0.6)" },
  signature: { ...lightStyles.signature, color: "rgba(255,255,255,0.6)" },
  headerActions: { position: "absolute", top: 12, right: 48, flexDirection: "row", gap: 8, zIndex: 3 },
  headerAction: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#333333", alignItems: "center", justifyContent: "center" },
  wallRow: { paddingHorizontal: 16, paddingTop: 16 },
  serviceCard: { ...lightStyles.serviceCard, width: 260, backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 16 },
  serviceGameTitle: { ...lightStyles.serviceGameTitle, color: "#FFFFFF" },
  serviceName: { ...lightStyles.serviceName, color: "rgba(255,255,255,0.54)" },
  actions: { ...lightStyles.actions, backgroundColor: "transparent" },
  button: { ...lightStyles.button, backgroundColor: "#333333" },
  buttonText: { ...lightStyles.buttonText, color: "#FFFFFF" },
  followedButton: { ...lightStyles.followedButton, backgroundColor: "#333333" },
  followedText: { ...lightStyles.followedText, color: "#FFFFFF" },
});
