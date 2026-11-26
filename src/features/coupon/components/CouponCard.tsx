import { Image } from "expo-image";
import { useId } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, {
  ClipPath,
  Defs,
  G,
  LinearGradient as SvgGradient,
  Mask,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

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
  /** 可用券点击「去使用」 */
  onUse?: (coupon: MyActivityCoupon) => void;
};

/** Figma 票券外形：含左右外圆角、中间上下弧线缺口、中缝穿孔点 */
const TICKET_PATH =
  "M341 0C342.105 5.9849e-05 343 0.895468 343 2V110C343 111.105 342.105 112 341 112H124C124 107.029 119.971 103 115 103C110.029 103 106 107.029 106 112H2C0.895431 112 4.83216e-08 111.105 0 110V2C0 0.895431 0.895431 0 2 0H106C106 4.97056 110.029 9 115 9C119.971 9 124 4.97056 124 0H341ZM115 89C113.343 89 112 90.3431 112 92C112 93.6569 113.343 95 115 95C116.657 95 118 93.6569 118 92C118 90.3431 116.657 89 115 89ZM115 75C113.343 75 112 76.3431 112 78C112 79.6569 113.343 81 115 81C116.657 81 118 79.6569 118 78C118 76.3431 116.657 75 115 75ZM115 61C113.343 61 112 62.3431 112 64C112 65.6569 113.343 67 115 67C116.657 67 118 65.6569 118 64C118 62.3431 116.657 61 115 61ZM115 47C113.343 47 112 48.3431 112 50C112 51.6569 113.343 53 115 53C116.657 53 118 51.6569 118 50C118 48.3431 116.657 47 115 47ZM115 33C113.343 33 112 34.3431 112 36C112 37.6569 113.343 39 115 39C116.657 39 118 37.6569 118 36C118 34.3431 116.657 33 115 33ZM115 19C113.343 19 112 20.3431 112 22C112 23.6569 113.343 25 115 25C116.657 25 118 23.6569 118 22C118 20.3431 116.657 19 115 19Z";

/**
 * 内描边路径（相对 337×106）。
 * 对齐 Figma 3600:140299 / 3600:140322：x=3 y=3 w=337 h=106（左右均 3px 间距）。
 * strokeWidth=2 + mask 做内侧描边（可视约 1px）；左白右 #3346E6。
 */
const BORDER_PATH =
  "M322.6 0C327.64 0 330.161 -0.000387516 332.086 0.980469C333.779 1.84333 335.157 3.2206 336.02 4.91406C337 6.83925 337 9.36007 337 14.4004V91.5996C337 96.6399 337 99.1608 336.02 101.086C335.157 102.779 333.779 104.157 332.086 105.02C330.161 106 327.64 106 322.6 106H123.622C122.29 100.824 117.592 97 112 97C106.408 97 101.71 100.824 100.378 106H14.4004C9.36007 106 6.83925 106 4.91406 105.02C3.2206 104.157 1.84333 102.779 0.980469 101.086C-0.000383972 99.1608 0 96.6399 0 91.5996V14.4004C0 9.36007 -0.000384454 6.83925 0.980469 4.91406C1.84333 3.2206 3.2206 1.84333 4.91406 0.980469C6.83925 -0.000384454 9.36007 0 14.4004 0H100.378C101.71 5.1757 106.408 9 112 9C117.592 9 122.29 5.1757 123.622 0H322.6Z";

const STUB_WIDTH = 115;
const CARD_HEIGHT = 112;
const CARD_DESIGN_WIDTH = 343;
const BORDER_INSET_LEFT = 3;
const BORDER_INSET_TOP = 3;
const BORDER_WIDTH = 337;
const BORDER_HEIGHT = 106;
const BORDER_STROKE_WIDTH = 2;

/** Figma 3600:140338：左右倾斜的角标底（parallelogram） */
const BADGE_BG_PATH =
  "M2.59401 0.790471C2.69281 0.3294 3.10027 0 3.57181 0H55.5264C56.163 0 56.6376 0.587017 56.5042 1.20953L53.9328 13.2095C53.834 13.6706 53.4265 14 52.955 14H1.00038C0.363739 14 -0.110816 13.413 0.0225795 12.7905L2.59401 0.790471Z";
const BADGE_WIDTH = 57;
const BADGE_HEIGHT = 14;

/**
 * 票券底图：单 Svg + viewBox 等比铺满卡片宽，避免独立 SVG 图片跨屏适配问题。
 * 外形 / 左渐变 / 内侧分色描边均在同一坐标系内绘制。
 */
function CouponCardBackground() {
  // 列表多卡并存时避免 gradient/mask id 冲突
  const uid = useId().replace(/:/g, "");
  const stubGradId = `couponStubGrad-${uid}`;
  const borderGradId = `couponBorderGrad-${uid}`;
  const ticketClipId = `couponTicketClip-${uid}`;
  const borderMaskId = `couponBorderMask-${uid}`;

  return (
    <Svg
      width="100%"
      height={CARD_HEIGHT}
      viewBox={`0 0 ${CARD_DESIGN_WIDTH} ${CARD_HEIGHT}`}
      preserveAspectRatio="none"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Defs>
        <SvgGradient id={stubGradId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#373BE4" />
          <Stop offset="0.25" stopColor="#295DEB" />
          <Stop offset="0.5" stopColor="#1C7FF2" />
          <Stop offset="0.75" stopColor="#0EA1F8" />
          <Stop offset="1" stopColor="#00C4FF" />
        </SvgGradient>
        <SvgGradient
          id={borderGradId}
          x1="0"
          y1="53"
          x2="337"
          y2="53"
          gradientUnits="userSpaceOnUse"
        >
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.333322" stopColor="#FFFFFF" />
          <Stop offset="0.333335" stopColor="#3346E6" />
          <Stop offset="1" stopColor="#3346E6" />
        </SvgGradient>
        <ClipPath id={ticketClipId}>
          <Path d={TICKET_PATH} />
        </ClipPath>
        <Mask
          id={borderMaskId}
          x={0}
          y={0}
          width={BORDER_WIDTH}
          height={BORDER_HEIGHT}
          maskUnits="userSpaceOnUse"
        >
          <Path d={BORDER_PATH} fill="#FFFFFF" />
        </Mask>
      </Defs>

      <Path d={TICKET_PATH} fill="#FFFFFF" />

      <G clipPath={`url(#${ticketClipId})`}>
        <Rect
          x={0}
          y={0}
          width={STUB_WIDTH}
          height={CARD_HEIGHT}
          fill={`url(#${stubGradId})`}
        />
      </G>

      <G transform={`translate(${BORDER_INSET_LEFT}, ${BORDER_INSET_TOP})`}>
        <Path
          d={BORDER_PATH}
          fill="none"
          stroke={`url(#${borderGradId})`}
          strokeWidth={BORDER_STROKE_WIDTH}
          mask={`url(#${borderMaskId})`}
        />
      </G>
    </Svg>
  );
}

/** 活动优惠券票券卡片；可用券可点右侧「去使用」。 */
export function CouponCard({
  coupon,
  showAction = true,
  onUse,
}: CouponCardProps) {
  const usable = coupon.usable;
  const amount = couponDiscountAmount(coupon);
  const unit = couponDiscountUnit(coupon);
  const caption = couponDiscountCaption(coupon);
  const action = couponActionText(coupon);
  const expiry = formatCouponExpiry(coupon.validEndTime);
  const isPercentage = coupon.discountType === "PERCENTAGE";
  const canUse = Boolean(showAction && usable && onUse);

  return (
    <View style={styles.card}>
      <CouponCardBackground />

      <View style={styles.stub}>
        <View style={styles.badge}>
          <Svg
            width={BADGE_WIDTH}
            height={BADGE_HEIGHT}
            viewBox="0 0 56.5268 14"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Path d={BADGE_BG_PATH} fill="#FFFFFF" fillOpacity={0.36} />
          </Svg>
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
      </View>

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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action}
            disabled={!canUse}
            onPress={() => {
              if (canUse) {
                onUse?.(coupon);
              }
            }}
            style={[
              styles.action,
              usable ? styles.actionUsable : styles.actionDisabled,
            ]}
          >
            <Text
              style={[
                styles.actionText,
                usable ? styles.actionTextUsable : styles.actionTextDisabled,
              ]}
            >
              {action}
            </Text>
          </Pressable>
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

const styles = StyleSheet.create({
  card: {
    height: CARD_HEIGHT,
    width: "100%",
    flexDirection: "row",
    backgroundColor: "transparent",
    // 对齐 Figma 卡片容器 rounded-[12px] + overflow-clip
    borderRadius: 12,
    overflow: "hidden",
  },
  stub: {
    width: `${(STUB_WIDTH / CARD_DESIGN_WIDTH) * 100}%`,
    height: CARD_HEIGHT,
    paddingTop: 16,
    paddingLeft: 16,
    paddingRight: 8,
    zIndex: 1,
  },
  badge: {
    width: BADGE_WIDTH,
    height: BADGE_HEIGHT,
    alignSelf: "flex-start",
    marginBottom: 8,
  },
  badgeBolt: {
    position: "absolute",
    left: 5,
    top: 2,
    width: 5,
    height: 10,
  },
  badgeText: {
    position: "absolute",
    left: 12,
    top: 0,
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
  body: {
    flex: 1,
    paddingTop: 14,
    paddingBottom: 12,
    paddingLeft: 16,
    paddingRight: 12,
    justifyContent: "flex-start",
    zIndex: 1,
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
    backgroundColor: "#3348E7",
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
