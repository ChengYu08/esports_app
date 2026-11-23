import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";
import {
  couponActionText,
  couponActivityBadge,
  couponDiscountAmount,
  couponDiscountCaption,
  couponDiscountUnit,
  formatCouponExpiry,
} from "@/features/coupon/utils/coupon-display";

const badgeBolt = require("../../../../assets/svgs/coupon-badge-bolt.svg");

type CouponCardProps = {
  coupon: MyActivityCoupon;
  /** 是否展示右侧状态按钮，默认 true；成功弹窗等场景可隐藏 */
  showAction?: boolean;
};

const USABLE_GRADIENT = ["#FF1F2E", "#FF1F4B", "#FF1F69"] as const;
const DISABLED_GRADIENT = ["#373BE4", "#1C7FF2", "#00C4FF"] as const;

/** 活动优惠券票券卡片（只展示，按钮无点击） */
export function CouponCard({ coupon, showAction = true }: CouponCardProps) {
  const usable = coupon.usable;
  const amount = couponDiscountAmount(coupon);
  const unit = couponDiscountUnit(coupon);
  const caption = couponDiscountCaption(coupon);
  const action = couponActionText(coupon);
  const expiry = formatCouponExpiry(coupon.validEndTime);
  const isPercentage = coupon.discountType === "PERCENTAGE";
  const gradient = usable ? USABLE_GRADIENT : DISABLED_GRADIENT;
  const borderColor = usable ? "#FF99AD" : "#CFDAF1";

  return (
    <View style={[styles.card, { borderColor }]}>
      <LinearGradient
        colors={[...gradient]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.stub}
      >
        <View style={styles.badge}>
          <Image
            accessibilityIgnoresInvertColors
            contentFit="contain"
            source={badgeBolt}
            style={styles.badgeBolt}
          />
          <Text style={styles.badgeText}>{couponActivityBadge(coupon.activityType)}</Text>
        </View>
        <View style={styles.amountRow}>
          <Text
            style={[styles.amount, isPercentage ? null : styles.amountFixed]}
            numberOfLines={1}
          >
            {amount}
          </Text>
          {isPercentage ? <Text style={styles.percent}>{unit}</Text> : null}
        </View>
        <Text style={styles.caption}>{caption}</Text>
      </LinearGradient>

      <View style={styles.notchTop} />
      <View style={styles.notchBottom} />
      <View style={styles.dash} />

      <View style={styles.body}>
        <View style={styles.main}>
          <Text style={styles.title} numberOfLines={1}>
            {coupon.couponName}
          </Text>
          {coupon.activityName ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {coupon.activityName}
            </Text>
          ) : null}
          {coupon.clubName ? (
            <View style={styles.clubRow}>
              <View style={styles.clubTag}>
                <Text style={styles.clubTagText}>俱乐部</Text>
              </View>
              <Text style={styles.clubName} numberOfLines={1}>
                {coupon.clubName}
              </Text>
            </View>
          ) : null}
        </View>

        {showAction ? (
          <View
            style={[
              styles.action,
              usable ? styles.actionUsable : styles.actionDisabled,
            ]}
            pointerEvents="none"
          >
            <Text style={[styles.actionText, usable ? styles.actionTextUsable : styles.actionTextDisabled]}>
              {action}
            </Text>
          </View>
        ) : null}

        {expiry ? (
          <Text style={styles.expiry} numberOfLines={1}>
            有效期至 {expiry}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const STUB_WIDTH = 115;
const CARD_HEIGHT = 112;

const styles = StyleSheet.create({
  card: {
    height: CARD_HEIGHT,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    flexDirection: "row",
  },
  stub: {
    width: STUB_WIDTH,
    height: CARD_HEIGHT,
    paddingTop: 16,
    paddingLeft: 16,
    paddingRight: 8,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    height: 14,
    paddingLeft: 5,
    paddingRight: 6,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.36)",
    gap: 2,
    marginBottom: 8,
  },
  badgeBolt: {
    width: 5,
    height: 10,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "500",
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
  },
  amount: {
    color: "#FFFFFF",
    fontSize: 42,
    lineHeight: 48,
    fontWeight: "600",
  },
  amountFixed: {
    fontSize: 36,
    lineHeight: 42,
  },
  percent: {
    color: "#FFFFFF",
    fontSize: 24,
    lineHeight: 28,
    fontWeight: "600",
    marginBottom: 4,
  },
  caption: {
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
    marginTop: 2,
  },
  notchTop: {
    position: "absolute",
    left: STUB_WIDTH - 9,
    top: -9,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#F2F2F2",
    zIndex: 2,
  },
  notchBottom: {
    position: "absolute",
    left: STUB_WIDTH - 9,
    bottom: -9,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#F2F2F2",
    zIndex: 2,
  },
  dash: {
    position: "absolute",
    left: STUB_WIDTH - StyleSheet.hairlineWidth,
    top: 14,
    bottom: 14,
    borderStyle: "dashed",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.58)",
    zIndex: 1,
  },
  body: {
    flex: 1,
    paddingTop: 14,
    paddingBottom: 12,
    paddingLeft: 16,
    paddingRight: 12,
    justifyContent: "flex-start",
  },
  main: {
    gap: 6,
    paddingRight: 56,
  },
  title: {
    color: "#000000",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  subtitle: {
    color: "rgba(0,0,0,0.6)",
    fontSize: 10,
    lineHeight: 14,
  },
  clubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  clubTag: {
    backgroundColor: "#FFE5EB",
    borderRadius: 2,
    paddingHorizontal: 2,
  },
  clubTagText: {
    color: "#FE1F4C",
    fontSize: 8,
    lineHeight: 14,
    fontWeight: "500",
  },
  clubName: {
    color: "rgba(0,0,0,0.6)",
    fontSize: 10,
    lineHeight: 14,
    flexShrink: 1,
  },
  action: {
    position: "absolute",
    right: 12,
    top: "50%",
    marginTop: -11,
    minHeight: 22,
    maxHeight: 22,
    paddingHorizontal: 6,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  actionUsable: {
    backgroundColor: "#FE1F4C",
    borderColor: "transparent",
  },
  actionDisabled: {
    backgroundColor: "#FFFFFF",
    borderColor: "#CACACC",
  },
  actionText: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
  },
  actionTextUsable: {
    color: "#FFFFFF",
  },
  actionTextDisabled: {
    color: "#CACACC",
  },
  expiry: {
    position: "absolute",
    left: 16,
    right: 12,
    bottom: 12,
    color: "rgba(0,0,0,0.35)",
    fontSize: 10,
    lineHeight: 14,
  },
});
