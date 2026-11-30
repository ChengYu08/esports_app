import { useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { setPendingActivityRules } from "@/features/activity/activity-rules-transfer";
import { computeActivityStatus } from "@/features/activity/activity-status";
import {
  formatCountdown,
  useActivityCountdown,
} from "@/features/activity/hooks/use-activity-detail";
import { openActivityCouponUse } from "@/features/activity/open-activity-coupon-use";
import type { ActivityThemeProps } from "@/features/activity/themes/types";
import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";
import { fitContainSize } from "@/features/home/home-popup-layout";

import { ACTIVITY_SECKILL_ASSETS } from "./assets";
import { SeckillImage } from "./SeckillImage";
import { useSeckillAssets } from "./use-seckill-assets";
import { CouponClaimSuccessDialog } from "./CouponClaimSuccessDialog";
import { useSeckillCouponClaim } from "./use-seckill-coupon-claim";
import { useSeckillJoin } from "./use-seckill-join";
import { useSeckillReservation } from "./use-seckill-reservation";

const FOOTER_CONTENT_BOTTOM = 28;
const COUNTDOWN_OVERLAP = 18;
const STOCK_COLOR_JOIN = "#111111";
const STOCK_COLOR_RESERVE = "#61412a";
const STOCK_COLOR_INCOMING = "#FFFFFF";
const DIALOG_HORIZONTAL_INSET = 32;
const DIALOG_VERTICAL_INSET = 48;

/** 秒杀活动 Theme：UI + 状态机 + 倒计时 + 预约/进试音房交互。 */
export default function SeckillLandingView({ detail, insets, headerOffset }: ActivityThemeProps) {
  const queryClient = useQueryClient();
  const is880Price = detail.product.activityPrice === 880;
  const assets = useSeckillAssets(is880Price);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { nowMs, offsetMs } = useActivityCountdown(detail.serverTime);

  const computed = useMemo(
    () =>
      computeActivityStatus(
        {
          startTime: detail.startTime,
          endTime: detail.endTime,
          remainingStock: detail.remainingStock,
          buttonStatus: detail.buttonStatus,
          disabledReason: detail.disabledReason,
        },
        nowMs,
        offsetMs,
      ),
    [detail, nowMs, offsetMs],
  );

  // 倒计时：进行中显示距结束剩余，未开始显示距开抢剩余。
  const countdownMs = useMemo(() => {
    const serverNow = nowMs + offsetMs;
    if (computed.status === "NOT_STARTED") {
      const startMs = Date.parse(detail.startTime);
      return Number.isFinite(startMs) ? startMs - serverNow : 0;
    }
    const endMs = Date.parse(detail.endTime);
    return Number.isFinite(endMs) ? endMs - serverNow : 0;
  }, [computed.status, detail.endTime, detail.startTime, nowMs, offsetMs]);

  const { joinable, handleJoin, isMatching, resuming, handleResumeMatching } =
    useSeckillJoin(detail, computed);
  const {
    showReserve,
    showIncoming,
    reserving,
    handleReserve,
    successVisible,
    closeSuccessDialog,
  } = useSeckillReservation(detail, computed);
  const {
    showGoUse,
    usableUserCouponId,
    showGrabCoupon,
    canClaim,
    claiming,
    claimedCoupon,
    successVisible: claimSuccessVisible,
    closeSuccessDialog: closeClaimSuccessDialog,
    handleClaim,
  } = useSeckillCouponClaim(detail, computed, nowMs);

  const [dialogNatural, setDialogNatural] = useState<{ width: number; height: number } | null>(
    null,
  );

  const dialogSize = useMemo(() => {
    const maxWidth = Math.max(0, windowWidth - DIALOG_HORIZONTAL_INSET * 2);
    const maxHeight = Math.max(
      0,
      windowHeight - insets.top - insets.bottom - DIALOG_VERTICAL_INSET * 2,
    );
    if (!dialogNatural) {
      return { width: Math.min(maxWidth, 300), height: Math.min(maxWidth, 300) };
    }
    return fitContainSize(dialogNatural.width, dialogNatural.height, maxWidth, maxHeight);
  }, [dialogNatural, insets.bottom, insets.top, windowHeight, windowWidth]);

  const openRules = useCallback(() => {
    if (!detail.rules) {
      return;
    }
    setPendingActivityRules(detail.rules);
    // typedRoutes 生成滞后时 /activity/rules 可能尚未入库，运行时路由文件已存在
    router.push("/activity/rules" as Href);
  }, [detail.rules]);

  const handleGoUse = useCallback(() => {
    if (!usableUserCouponId) {
      return;
    }
    void openActivityCouponUse(usableUserCouponId, queryClient);
  }, [usableUserCouponId, queryClient]);

  const handleClaimedUse = useCallback(
    (coupon: MyActivityCoupon) => {
      void openActivityCouponUse(coupon.userCouponId, queryClient);
    },
    [queryClient],
  );

  const activityEnded = detail.buttonStatus === "ENDED";
  const showCountdown = activityEnded || (
    !showGoUse &&
    (computed.status === "ACTIVE" || computed.status === "NOT_STARTED")
  );
  const countdownLabel =
    activityEnded
      ? "活动已结束"
      : computed.status === "NOT_STARTED"
        ? `距开抢：${formatCountdown(countdownMs)}`
        : `活动倒计时：${formatCountdown(countdownMs)}`;

  const stockText = (
    remainingColor: string,
  ) => (
    <View style={styles.joinContent}>
      <Text style={[styles.joinSubText, { color: remainingColor }]}>
        今日剩余名额：
        <Text style={styles.joinSubTextStrong}>{detail.remainingStock}</Text>
      </Text>
    </View>
  );

  if (!assets) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#4D8BFF" />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <SeckillImage
          uri={assets.bg}
          fallbackUri={ACTIVITY_SECKILL_ASSETS.bg}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      </View>

      {/* 与 Shell 绝对定位导航对齐，避免内容顶到状态栏下。 */}
      <View style={{ height: headerOffset }} />

      <View style={styles.body}>
        {detail.rules ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="查看活动规则"
            style={styles.rulesButton}
            onPress={openRules}
          >
            <SeckillImage
              uri={assets.rules}
              fallbackUri={ACTIVITY_SECKILL_ASSETS.rules}
              style={styles.rulesImage}
              contentFit="contain"
            />
          </Pressable>
        ) : null}

        <View style={styles.hero}>
          <SeckillImage
            uri={is880Price ? assets.title88 : assets.title99}
            fallbackUri={is880Price ? ACTIVITY_SECKILL_ASSETS.title88 : ACTIVITY_SECKILL_ASSETS.title99}
            style={styles.titleImage}
            contentFit="contain"
          />
        </View>

        <View style={styles.priceBlock}>
          <SeckillImage
            uri={is880Price ? assets.price880 : assets.price990}
            fallbackUri={is880Price ? ACTIVITY_SECKILL_ASSETS.price880 : ACTIVITY_SECKILL_ASSETS.price990}
            style={styles.priceImage}
            contentFit="contain"
          />
        </View>
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + FOOTER_CONTENT_BOTTOM }]}>
        <View style={styles.ctaWrap}>
          {showGoUse && !activityEnded ? (
            <View style={styles.grabbedBadgeWrap} pointerEvents="none">
              <SeckillImage
                uri={assets.grabbedBadge}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.grabbedBadge}
                style={styles.grabbedBadgeImage}
                contentFit="contain"
                accessibilityLabel="已抢到"
              />
            </View>
          ) : showCountdown ? (
            <View style={styles.countdownWrap}>
              <SeckillImage
                uri={assets.countdownBg}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.countdownBg}
                style={styles.countdownBg}
                contentFit="fill"
              />
              <Text
                style={styles.countdownText}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {countdownLabel}
              </Text>
            </View>
          ) : null}
          {activityEnded ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="活动已结束"
              disabled
              style={styles.joinButton}
            >
              <SeckillImage
                uri={assets.endedBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.endedBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
            </Pressable>
          ) : isMatching ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="派单中"
              disabled={resuming}
              onPress={handleResumeMatching}
              style={({ pressed }) => [
                styles.joinButton,
                resuming && styles.joinDisabled,
                pressed && !resuming && styles.joinPressed,
              ]}
            >
              <SeckillImage
                uri={assets.matchingBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.matchingBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
            </Pressable>
          ) : showGoUse ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="去使用"
              onPress={handleGoUse}
              style={({ pressed }) => [
                styles.joinButton,
                pressed && styles.joinPressed,
              ]}
            >
              <SeckillImage
                uri={assets.goUseBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.goUseBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
            </Pressable>
          ) : computed.status === "SOLD_OUT" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="已抢光"
              disabled
              style={styles.joinButton}
            >
              <SeckillImage
                uri={assets.soldOutBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.soldOutBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
            </Pressable>
          ) : showReserve ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="预约"
              disabled={reserving}
              onPress={handleReserve}
              style={({ pressed }) => [
                styles.joinButton,
                reserving && styles.joinDisabled,
                pressed && !reserving && styles.joinPressed,
              ]}
            >
              <SeckillImage
                uri={assets.reserveBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.reserveBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
              {stockText(STOCK_COLOR_RESERVE)}
            </Pressable>
          ) : showIncoming ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="即将开抢"
              disabled
              style={styles.joinButton}
            >
              <SeckillImage
                uri={assets.incomingBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.incomingBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
              {stockText(STOCK_COLOR_INCOMING)}
            </Pressable>
          ) : showGrabCoupon ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="立即抢券"
              disabled={!canClaim || claiming}
              onPress={handleClaim}
              style={({ pressed }) => [
                styles.joinButton,
                (!canClaim || claiming) && styles.joinDisabled,
                pressed && canClaim && !claiming && styles.joinPressed,
              ]}
            >
              <SeckillImage
                uri={assets.grabCouponBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.grabCouponBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
              {stockText(STOCK_COLOR_JOIN)}
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="立即参与"
              disabled={!joinable}
              onPress={handleJoin}
              style={({ pressed }) => [
                styles.joinButton,
                !joinable && styles.joinDisabled,
                pressed && joinable && styles.joinPressed,
              ]}
            >
              <SeckillImage
                uri={assets.joinBtn}
                fallbackUri={ACTIVITY_SECKILL_ASSETS.joinBtn}
                style={styles.joinBg}
                contentFit="fill"
              />
              {stockText(STOCK_COLOR_JOIN)}
            </Pressable>
          )}
        </View>
      </View>

      <Modal
        visible={successVisible}
        transparent
        animationType="fade"
        onRequestClose={closeSuccessDialog}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭预约成功弹窗"
          style={styles.dialogBackdrop}
          onPress={closeSuccessDialog}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="知道了"
            onPress={closeSuccessDialog}
            style={({ pressed }) => [pressed && styles.joinPressed]}
          >
            <SeckillImage
              uri={assets.reserveSuccessDialog}
              fallbackUri={ACTIVITY_SECKILL_ASSETS.reserveSuccessDialog}
              style={{ width: dialogSize.width, height: dialogSize.height }}
              contentFit="contain"
              onLoad={({ source }) => {
                if (source.width > 0 && source.height > 0) {
                  setDialogNatural({ width: source.width, height: source.height });
                }
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      <CouponClaimSuccessDialog
        visible={claimSuccessVisible}
        coupon={claimedCoupon}
        onClose={closeClaimSuccessDialog}
        onUse={handleClaimedUse}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: "#0C0C2E", alignItems: "center", justifyContent: "center" },
  root: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
  rulesButton: {
    position: "absolute",
    top: 4,
    right: 0,
    zIndex: 1,
  },
  rulesImage: {
    width: 72,
    height: 23,
  },
  hero: {
    alignItems: "center",
    paddingTop: 80,
    paddingHorizontal: 16,
  },
  titleImage: {
    width: "100%",
    aspectRatio: 1348 / 450,
  },
  priceBlock: {
    marginTop: 60,
    alignItems: "center",
    transform: [{ translateX: 14 }],
  },
  priceImage: {
    width: 180,
    aspectRatio: 675 / 487,
  },
  footer: {
    paddingTop: 8,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  ctaWrap: {
    width: 252,
    alignItems: "center",
    transform: [{ translateY: -120 }],
  },
  countdownWrap: {
    zIndex: 1,
    marginBottom: -COUNTDOWN_OVERLAP,
    // 资源 550×160 @3x，再缩放到 95%
    width: (550 / 3) * 0.9,
    height: (160 / 3) * 0.9,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateX: 70 }, { translateY: 0 }],
  },
  countdownBg: {
    ...StyleSheet.absoluteFill,
  },
  grabbedBadgeWrap: {
    zIndex: 1,
    marginBottom: -COUNTDOWN_OVERLAP,
    // 资源 550×159 @3x，再缩放到 95%
    width: (550 / 3) * 0.9,
    height: (159 / 3) * 0.9,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateX: 70 }, { translateY: 0 }],
  },
  grabbedBadgeImage: {
    width: "100%",
    height: "100%",
  },
  countdownText: {
    width: "100%",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
    color: "#000000",
    textAlign: "center",
    transform: [{ translateX: 4 }, { translateY: -1 }],
  },
  joinButton: {
    width: "100%",
    aspectRatio: 914 / 261,
    alignItems: "center",
    justifyContent: "center",
  },
  joinBg: {
    ...StyleSheet.absoluteFill,
  },
  joinContent: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 10,
  },
  joinDisabled: {
    opacity: 0.45,
  },
  joinPressed: {
    opacity: 0.85,
  },
  joinSubText: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
  },
  joinSubTextStrong: {
    fontWeight: "700",
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: DIALOG_HORIZONTAL_INSET,
  },
});



