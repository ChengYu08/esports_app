import { useAuthStore } from "@esports/auth";
import { create } from "zustand";

import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";

type ClaimedCouponFallback = {
  token: string;
  activityCode: string;
  coupon: MyActivityCoupon;
};

type ClaimedCouponFallbackStore = {
  fallback: ClaimedCouponFallback | null;
  setFallback: (fallback: ClaimedCouponFallback) => void;
  clearCoupon: (userCouponId: number) => void;
};

export const useClaimedCouponFallback = create<ClaimedCouponFallbackStore>((set) => ({
  fallback: null,
  setFallback: (fallback) => set({ fallback }),
  clearCoupon: (userCouponId) => set((state) => ({
    fallback: state.fallback?.coupon.userCouponId === userCouponId ? null : state.fallback,
  })),
}));

useAuthStore.subscribe((state) => {
  const fallback = useClaimedCouponFallback.getState().fallback;
  if (fallback && fallback.token !== state.accessToken) {
    useClaimedCouponFallback.getState().clearCoupon(fallback.coupon.userCouponId);
  }
});
