import { addSurcharge } from "@/features/order/surcharge";
import { parseServerDateTime } from "@/shared/time/server-date";
import type { QuickMatchGrabItem, QuickMatchRequestDetail } from "./api/match.types";

export function canRaiseMatchPrice(detail: QuickMatchRequestDetail | null | undefined, userId: string | number | undefined, now: number): boolean {
  if (!detail || userId == null || detail.status !== "MATCHING" || detail.publishSource === "ACTIVITY" || detail.activityCode) {
    return false;
  }
  if (detail.expireTime && !(parseServerDateTime(detail.expireTime) > now)) {
    return false;
  }
  return detail.buyerUserId === String(userId)
    || (detail.publishType === "RECEPTION" && detail.dispatcherUserId === String(userId));
}

/** 派单价格按一人预估，选人后每位陪玩各加一次；实际应付以支付预览为准。 */
export function matchSurchargeEstimate(detail: QuickMatchRequestDetail, selected: QuickMatchGrabItem[]): string | null {
  const { maleUnitPrice: male, femaleUnitPrice: female, genderRequirement, surchargeAmount = 0, quantity = 1 } = detail;
  const priceForSex = (sex: number) => sex === 1 ? male : sex === 2 ? female : undefined;
  const totalFor = (price: number) => addSurcharge(price * quantity, surchargeAmount);
  if (selected.length) {
    const prices = selected.map((grab) => grab.unitPrice ?? priceForSex(grab.sex) ?? priceForSex(genderRequirement ?? 0));
    if (!prices.every((price): price is number => price != null && price > 0)) {
      return null;
    }
    return String(addSurcharge(prices.reduce((total, price) => total + totalFor(price), 0), 0));
  }
  const unitPrices = (genderRequirement === 1 || genderRequirement === 2 ? [priceForSex(genderRequirement)] : [male, female])
    .filter((price): price is number => price != null && price > 0);
  if (!unitPrices.length) {
    return null;
  }
  const min = totalFor(Math.min(...unitPrices));
  const max = totalFor(Math.max(...unitPrices));
  return min === max ? String(min) : `${min}～${max}`;
}
