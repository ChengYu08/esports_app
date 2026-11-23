import {
  formatServerDateTime,
  parseServerDateTime,
} from "@/shared/time/server-date";

import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";

/** 有效期展示：YYYY/MM/DD HH:mm:ss */
export function formatCouponExpiry(value?: string | null): string {
  if (typeof value !== "string" || value.trim() === "") return "";
  const epoch = parseServerDateTime(value);
  if (!Number.isFinite(epoch)) return value.trim();
  return formatServerDateTime(epoch).replace(/-/g, "/");
}

export function couponActivityBadge(activityType?: string | null): string {
  return activityType === "ACTIVITY_COUPON_CLAIM" ? "秒杀专享" : "活动专享";
}

export function couponDiscountAmount(coupon: MyActivityCoupon): string {
  return Number(coupon.discountValue || 0).toFixed(0);
}

export function couponDiscountUnit(coupon: MyActivityCoupon): string {
  if (coupon.discountType === "PERCENTAGE") return "%";
  if (coupon.paymentMethodCode === "DIAMOND" || !coupon.paymentMethodCode) {
    return "钻石";
  }
  return "优惠";
}

export function couponDiscountCaption(coupon: MyActivityCoupon): string {
  if (coupon.discountType === "PERCENTAGE") return "折扣";
  if (coupon.paymentMethodCode === "DIAMOND" || !coupon.paymentMethodCode) {
    return "钻石";
  }
  return "优惠";
}

export function couponActionText(coupon: MyActivityCoupon): string {
  if (coupon.usable) return "去使用";
  if (coupon.status === "USED") return "已使用";
  if (coupon.status === "INVALID") return "已失效";
  return "已过期";
}
