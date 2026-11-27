import { describe, expect, it } from "vitest";

import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";
import {
  couponActionText,
  couponActivityBadge,
  couponDiscountAmount,
  couponDiscountCaption,
  couponDiscountUnit,
  formatCouponExpiry,
} from "./coupon-display";

function coupon(
  partial: Partial<MyActivityCoupon> & Pick<MyActivityCoupon, "status" | "usable">,
): MyActivityCoupon {
  return {
    userCouponId: 1,
    couponId: 1,
    couponName: "测试券",
    discountType: "FIXED_AMOUNT",
    discountValue: 690,
    sourceType: "ACTIVITY",
    activityId: 1,
    activityType: "ACTIVITY_COUPON_CLAIM",
    ...partial,
  };
}

describe("coupon-display", () => {
  it("formats expiry with slashes", () => {
    expect(formatCouponExpiry("2026-11-22 18:59:00")).toBe(
      "2026/11/22 18:59:00",
    );
  });

  it("resolves badge and discount labels", () => {
    expect(couponActivityBadge("ACTIVITY_COUPON_CLAIM")).toBe("秒杀专享");
    expect(couponActivityBadge("OTHER")).toBe("活动专享");
    expect(couponDiscountAmount(coupon({ status: "UNUSED", usable: true }))).toBe(
      "690",
    );
    expect(
      couponDiscountUnit(
        coupon({ status: "UNUSED", usable: true, discountType: "PERCENTAGE" }),
      ),
    ).toBe("%");
    expect(
      couponDiscountCaption(
        coupon({ status: "UNUSED", usable: true, discountType: "PERCENTAGE" }),
      ),
    ).toBe("折扣");
    expect(
      couponDiscountCaption(
        coupon({
          status: "UNUSED",
          usable: true,
          paymentMethodCode: "DIAMOND",
        }),
      ),
    ).toBe("钻石");
  });

  it("resolves action text by status", () => {
    expect(couponActionText(coupon({ status: "UNUSED", usable: true }))).toBe(
      "去使用",
    );
    expect(couponActionText(coupon({ status: "USED", usable: false }))).toBe(
      "已使用",
    );
    expect(couponActionText(coupon({ status: "EXPIRED", usable: false }))).toBe(
      "已过期",
    );
    expect(couponActionText(coupon({ status: "INVALID", usable: false }))).toBe(
      "已失效",
    );
  });
});
