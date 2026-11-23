import { apiClient } from "@/core/network/api-client";

import type {
  CouponListTab,
  MyActivityCouponPage,
  UserCouponStatus,
} from "./coupon.types";

type ApiEnvelope<T> = { code?: string; info?: string; data?: T };

export const COUPON_PAGE_SIZE = 12;

function requireSuccess<T>(response: ApiEnvelope<T>, fallback: string): T {
  if (response.code !== "SUCCESS" || response.data === undefined) {
    throw new Error(response.info || fallback);
  }
  return response.data;
}

/** Tab → 接口 action.status；全部不传 status */
export function couponTabToStatus(
  tab: CouponListTab,
): UserCouponStatus | undefined {
  if (tab === "EXPIRED") return "EXPIRED";
  if (tab === "USED") return "USED";
  return undefined;
}

export async function pageMyActivityCoupons(
  token: string,
  page = 1,
  pageSize = COUPON_PAGE_SIZE,
  status?: UserCouponStatus,
  signal?: AbortSignal,
): Promise<MyActivityCouponPage> {
  const action =
    status === undefined ? {} : { status };
  const response = await apiClient<ApiEnvelope<MyActivityCouponPage>>(
    "/client/v1/activity/coupon/my/page",
    {
      method: "POST",
      token,
      signal,
      body: { page, pageSize, action },
    },
  );
  return requireSuccess(response, "优惠券列表加载失败");
}

export function couponsNextPage(
  page: MyActivityCouponPage,
  currentPage: number,
  pageSize = COUPON_PAGE_SIZE,
): number | undefined {
  const count = page.records?.length ?? 0;
  if (count === 0) return undefined;
  const totalPages = page.pages ?? page.totalPages;
  if (typeof totalPages === "number" && Number.isFinite(totalPages)) {
    return currentPage < totalPages ? currentPage + 1 : undefined;
  }
  if (page.total != null) {
    return currentPage * pageSize < Number(page.total)
      ? currentPage + 1
      : undefined;
  }
  return count === pageSize ? currentPage + 1 : undefined;
}
