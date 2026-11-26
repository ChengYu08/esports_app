import { parseServerDateTime } from "@/shared/time/server-date";
import type { ProxyFilter, ProxyOrderItem, ProxyOrderRecord } from "./proxy-order.api";

/** 仅按接口明确返回的状态分类，已建单不能推断为已支付。 */
export function proxyOrderStatus(item: ProxyOrderRecord, now: number): { label: string; filter: ProxyFilter } {
  if (item.status === "PAID") {
    return { label: "已支付", filter: "paid" };
  }
  if (item.status === "CANCELLED") {
    return { label: "已取消", filter: "cancelled" };
  }
  if (item.status === "EXPIRED") {
    return { label: "已过期", filter: "expired" };
  }
  if (item.status === "INVALIDATED") {
    return { label: "已失效", filter: "all" };
  }
  const deadline = parseServerDateTime(item.expireTime);
  if ((item.status === "WAITING_CONFIRM" || item.status === "MATCHING") && Number.isFinite(deadline) && deadline <= now) {
    return { label: "已过期", filter: "expired" };
  }
  if (item.status === "MATCHING" || (item.status === "WAITING_CONFIRM" && item.dispatchType === "MATCH")) {
    return { label: "匹配中", filter: "matching" };
  }
  if (item.status === "WAITING_CONFIRM" || item.status === "WAITING_PAYMENT") {
    return { label: "待支付", filter: "all" };
  }
  if (item.status === "ORDERED" || item.status === "CONVERTED") {
    return { label: "已下单", filter: "all" };
  }
  return { label: item.status || "处理中", filter: "all" };
}

export function proxyBillingLabel(unit?: string | null): string {
  if (unit === "小时") {
    return "时长";
  }
  if (unit === "局") {
    return "对局数";
  }
  return unit ? `${unit}数` : "计费";
}

/** 单位缺失时明确标注，避免将局数误写成小时。 */
export function proxyBillingValue(quantity?: number | null, unit?: string | null): string {
  if (quantity == null) {
    return "-";
  }
  const normalizedUnit = unit?.trim();
  return normalizedUnit ? `${quantity} ${normalizedUnit}` : `${quantity}（单位未提供）`;
}

/**
 * 指定派单明细的加粗标题：「游戏/模式」（设计稿 3308-145506，两段之间不留空格）。
 * 游戏名、模式名优先取服务端下发值；缺失时按报价服务固定的「游戏 / 模式 / 等级 / 服务名」规则
 * 从展示名取前两段，展示名也没有时返回 null（不渲染标题）。
 */
export function proxyItemTitle(item: Pick<ProxyOrderItem, "displayName" | "gameName" | "modeName">): string | null {
  const title = [item.gameName?.trim(), item.modeName?.trim()].filter(Boolean).join("/");
  if (title) {
    return title;
  }
  const segments = (item.displayName ?? "").split(" / ").map((segment) => segment.trim()).filter(Boolean);
  if (segments.length === 0) {
    return null;
  }
  return segments.length > 2 ? segments.slice(0, 2).join("/") : segments.join("/");
}
