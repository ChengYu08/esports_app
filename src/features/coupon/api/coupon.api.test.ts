import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/core/network/api-client";

import {
  COUPON_PAGE_SIZE,
  couponTabToStatus,
  couponsNextPage,
  pageMyActivityCoupons,
} from "./coupon.api";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
afterEach(() => vi.resetAllMocks());

describe("couponTabToStatus", () => {
  it("maps tabs to API status", () => {
    expect(couponTabToStatus("ALL")).toBeUndefined();
    expect(couponTabToStatus("EXPIRED")).toBe("EXPIRED");
    expect(couponTabToStatus("USED")).toBe("USED");
  });
});

describe("couponsNextPage", () => {
  it("returns next page from pages", () => {
    expect(
      couponsNextPage({ pages: 3, records: [{ userCouponId: 1 } as never] }, 1),
    ).toBe(2);
    expect(
      couponsNextPage({ pages: 1, records: [{ userCouponId: 1 } as never] }, 1),
    ).toBeUndefined();
  });

  it("stops when records empty", () => {
    expect(couponsNextPage({ pages: 5, records: [] }, 1)).toBeUndefined();
  });

  it("falls back to pageSize length", () => {
    const records = Array.from({ length: COUPON_PAGE_SIZE }, (_, i) => ({
      userCouponId: i,
    })) as never[];
    expect(couponsNextPage({ records }, 2)).toBe(3);
  });
});

describe("pageMyActivityCoupons", () => {
  it("posts page body without status for ALL", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: { records: [], total: 0, pages: 0 },
    });
    await pageMyActivityCoupons("token", 1, 12);
    expect(apiClient).toHaveBeenCalledWith("/client/v1/activity/coupon/my/page", {
      method: "POST",
      token: "token",
      signal: undefined,
      body: { page: 1, pageSize: 12, action: {} },
    });
  });

  it("posts status filter when provided", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: { records: [], total: 0, pages: 0 },
    });
    await pageMyActivityCoupons("token", 2, 12, "EXPIRED");
    expect(apiClient).toHaveBeenCalledWith("/client/v1/activity/coupon/my/page", {
      method: "POST",
      token: "token",
      signal: undefined,
      body: { page: 2, pageSize: 12, action: { status: "EXPIRED" } },
    });
  });
});
