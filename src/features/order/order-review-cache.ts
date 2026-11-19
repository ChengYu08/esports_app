import { storage } from "@/core/storage/storage";

import type { OrderReview } from "./order.api";

/**
 * 已评价快照缓存（对齐 PC 端 OrderCenterDrawer 的 REVIEW_CACHE_KEY 语义）：
 * 评价提交后列表/详情接口未必立刻回填 reviewExists/reviewId，
 * 本机用这份快照兜底判定「已评价」，避免评价完还能再次评价。
 */
const REVIEW_CACHE_KEY = "pzdj_order_review_cache_v1";

export type OrderReviewSnapshot = OrderReview & { reviewId?: number };

/** 内存快照：mapOrder 同步判定「已评价」时读取；持久化仅作下次启动回灌 */
const snapshotByOrderNo = new Map<string, OrderReviewSnapshot>();
let hydrated = false;

/** 解析持久化的快照缓存，脏数据逐条容错（对齐 PC loadReviewCache） */
export function parseOrderReviewSnapshotCache(
  raw: string | null,
): Map<string, OrderReviewSnapshot> {
  const map = new Map<string, OrderReviewSnapshot>();
  if (!raw) {
    return map;
  }
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return map;
  }
  if (!obj || typeof obj !== "object") {
    return map;
  }
  for (const [orderNo, snapshot] of Object.entries(
    obj as Record<string, unknown>,
  )) {
    if (!orderNo || !snapshot || typeof snapshot !== "object") {
      continue;
    }
    const record = snapshot as Partial<OrderReviewSnapshot>;
    map.set(orderNo, {
      reviewId:
        typeof record.reviewId === "number" && record.reviewId > 0
          ? record.reviewId
          : undefined,
      rating: Math.min(5, Math.max(1, Number(record.rating) || 5)),
      content: typeof record.content === "string" ? record.content : "",
      imageUrls: Array.isArray(record.imageUrls)
        ? record.imageUrls.filter(
            (url): url is string => typeof url === "string" && url !== "",
          )
        : [],
      anonymous: record.anonymous === true,
    });
  }
  return map;
}

/** 首次访问时把持久化快照灌进内存；本会话已写入的条目优先，不被旧数据覆盖 */
function ensureHydrated() {
  if (hydrated) {
    return;
  }
  hydrated = true;
  storage
    .get(REVIEW_CACHE_KEY)
    .then((raw) => {
      for (const [orderNo, snapshot] of parseOrderReviewSnapshotCache(raw)) {
        if (!snapshotByOrderNo.has(orderNo)) {
          snapshotByOrderNo.set(orderNo, snapshot);
        }
      }
    })
    .catch(() => undefined);
}

function persist() {
  const obj: Record<string, OrderReviewSnapshot> = {};
  snapshotByOrderNo.forEach((snapshot, orderNo) => {
    obj[orderNo] = snapshot;
  });
  void storage.set(REVIEW_CACHE_KEY, JSON.stringify(obj)).catch(
    () => undefined,
  );
}

export function getOrderReviewSnapshot(
  orderNo: string,
): OrderReviewSnapshot | null {
  if (!orderNo) {
    return null;
  }
  ensureHydrated();
  return snapshotByOrderNo.get(orderNo) ?? null;
}

export function saveOrderReviewSnapshot(
  orderNo: string,
  snapshot: OrderReviewSnapshot,
): void {
  if (!orderNo) {
    return;
  }
  ensureHydrated();
  snapshotByOrderNo.set(orderNo, { ...snapshot });
  persist();
}

export function clearOrderReviewSnapshot(orderNo: string): void {
  if (!orderNo || !snapshotByOrderNo.has(orderNo)) {
    return;
  }
  snapshotByOrderNo.delete(orderNo);
  persist();
}
