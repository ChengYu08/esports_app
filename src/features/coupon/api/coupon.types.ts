/** 用户券状态（列表筛选仅用 UNUSED/USED/EXPIRED；INVALID 仅作展示） */
export type UserCouponStatus = "UNUSED" | "USED" | "EXPIRED" | "INVALID";

/** 优惠券列表 Tab；全部不传 status */
export type CouponListTab = "ALL" | "EXPIRED" | "USED";

export type MyActivityCoupon = {
  userCouponId: number;
  couponId: number;
  couponName: string;
  discountType: "FIXED_AMOUNT" | "PERCENTAGE";
  discountValue: number;
  paymentMethodCode?: string | null;
  sourceType: string;
  activityId: number;
  activityType: string;
  activityName?: string | null;
  clubId?: number | null;
  clubName?: string | null;
  acquiredTime?: string | null;
  validStartTime?: string | null;
  validEndTime?: string | null;
  status: UserCouponStatus;
  usable: boolean;
};

export type MyActivityCouponPage = {
  current?: number;
  page?: number;
  pages?: number;
  totalPages?: number;
  total?: number;
  records?: MyActivityCoupon[];
};
