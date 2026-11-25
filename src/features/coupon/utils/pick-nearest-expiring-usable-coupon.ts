import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";

/**
 * 从未用券列表中选出：UNUSED + usable + 未过期，且 validEndTime 最近的一张。
 * 无有效候选返回 null。
 */
export function pickNearestExpiringUsableCoupon(
  records: MyActivityCoupon[] | null | undefined,
  nowMs: number = Date.now(),
): MyActivityCoupon | null {
  if (!records?.length) return null;

  let best: MyActivityCoupon | null = null;
  let bestEndMs = Number.POSITIVE_INFINITY;

  for (const item of records) {
    if (item.status !== "UNUSED" || !item.usable) continue;
    const endRaw = item.validEndTime;
    if (endRaw == null || !String(endRaw).trim()) continue;
    const endMs = Date.parse(String(endRaw));
    if (!Number.isFinite(endMs) || endMs <= nowMs) continue;
    if (endMs < bestEndMs) {
      best = item;
      bestEndMs = endMs;
    }
  }

  return best;
}
