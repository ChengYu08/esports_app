import { describe, expect, it } from "vitest";

import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";
import { pickNearestExpiringUsableCoupon } from "./pick-nearest-expiring-usable-coupon";

function coupon(
  partial: Partial<MyActivityCoupon> &
    Pick<MyActivityCoupon, "userCouponId" | "status" | "usable">,
): MyActivityCoupon {
  return {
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

const NOW = Date.parse("2026-11-24T12:00:00+08:00");

describe("pickNearestExpiringUsableCoupon", () => {
  it("returns null for empty or all invalid", () => {
    expect(pickNearestExpiringUsableCoupon([], NOW)).toBeNull();
    expect(
      pickNearestExpiringUsableCoupon(
        [
          coupon({
            userCouponId: 1,
            status: "UNUSED",
            usable: false,
            validEndTime: "2026-11-25 12:00:00",
          }),
          coupon({
            userCouponId: 2,
            status: "USED",
            usable: true,
            validEndTime: "2026-11-25 12:00:00",
          }),
          coupon({
            userCouponId: 3,
            status: "UNUSED",
            usable: true,
            validEndTime: "2026-11-23 12:00:00",
          }),
        ],
        NOW,
      ),
    ).toBeNull();
  });

  it("picks the unused usable coupon with earliest validEndTime", () => {
    const nearest = pickNearestExpiringUsableCoupon(
      [
        coupon({
          userCouponId: 10,
          status: "UNUSED",
          usable: true,
          validEndTime: "2026-11-30 18:00:00",
        }),
        coupon({
          userCouponId: 11,
          status: "UNUSED",
          usable: true,
          validEndTime: "2026-11-25 10:00:00",
        }),
        coupon({
          userCouponId: 12,
          status: "UNUSED",
          usable: true,
          validEndTime: "2026-12-01 10:00:00",
        }),
      ],
      NOW,
    );
    expect(nearest?.userCouponId).toBe(11);
  });
});
