/**
 * 普通及活动派单无人接单引导（对齐 PC 端 QuickMatchFloatingHost 语义）：
 * - 用户自发派单发布后，
 *   超过延时（配置中心 NO_GRAB_REMINDER_DELAY_MS，默认 30 秒）仍无人抢单时，
 *   提示老板前往频道大厅咨询接待客服。
 * - 计时基准：max(派单 createTime, 首次观察到该派单的时刻) + 延时。移动端老板发布后
 *   不一定立即进匹配页（试音房、通知入口、活动页恢复），从进页时刻重新起算避免立即弹。
 * - 每单只提示一次：需求号维度模块级记忆，匹配页退出重进不会重复弹出。
 * - 延时配置应用生命周期内只请求一次；未启用/拉取失败回退默认值，不阻塞检测。
 */
import { apiClient } from "@/core/network/api-client";
import { storage } from "@/core/storage/storage";
import { parseServerDateTime } from "@/shared/time/server-date";
import {
  isQuickMatchActive,
  type QuickMatchGrabItem,
  type QuickMatchRequestDetail,
} from "./api/match.types";

/** 配置中心 key（与 PC 端一致） */
export const NO_GRAB_REMINDER_DELAY_KEY = "NO_GRAB_REMINDER_DELAY_MS";
/** 兜底延时（毫秒）：配置中心未启用/拉取失败时使用，与 PC 端默认一致 */
export const DEFAULT_NO_GRAB_REMINDER_DELAY_MS = 30_000;

/** 已提示过（或确认无需提示）的需求号，跨页面重进有效，每单只提示一次 */
const handledRequestNos = new Set<string>();
/** 实际展示记录与无房间等跳过记录分开，只有前者停止自动加价提醒。 */
const shownRequestKeys = new Set<string>();
const historyTasks = new Map<string, Promise<void>>();
const historyKey = (accountId: string) => `quick-match-lobby-shown:${accountId}`;
const requestKey = (requestNo: string, accountId: string) => JSON.stringify([accountId, requestNo]);
/**
 * 首次观察到派单的时刻（毫秒）：移动端老板发布/被发起派单后不一定立即进匹配页
 * （试音房、通知入口、活动页恢复），以 max(createTime, 首次观察时刻) 作为 30 秒
 * 计时基准，避免一进匹配页就立即弹出已超时的提示。
 */
const firstObservedAtMs = new Map<string, number>();
let delayMsCache: number | null = null;
let delayRequest: Promise<number> | null = null;

export function markNoGrabLobbyHandled(requestNo: string, accountId = ""): void {
  handledRequestNos.add(requestKey(requestNo, accountId));
}

export function isNoGrabLobbyHandled(requestNo: string, accountId = ""): boolean {
  return handledRequestNos.has(requestKey(requestNo, accountId));
}

export function hasShownNoGrabLobby(accountId: string, requestNo: string): boolean {
  return shownRequestKeys.has(requestKey(requestNo, accountId));
}

/** 每个账号只持久化最近展示引导的派单，APP 重启后仍停止该单自动加价提醒。 */
export function restoreNoGrabLobbyShown(accountId: string, requestNo: string): Promise<void> {
  if (!accountId || !requestNo) {
    return Promise.resolve();
  }
  const key = requestKey(requestNo, accountId);
  const existing = historyTasks.get(key);
  if (existing) {
    return existing;
  }
  const task = storage.get(historyKey(accountId)).then(saved => {
    if (saved === requestNo) {
      shownRequestKeys.add(key);
      markNoGrabLobbyHandled(requestNo, accountId);
    }
  }).catch(() => {
    // 本地存储不可用时保留运行期间的状态，不影响派单流程。
  });
  historyTasks.set(key, task);
  return task;
}

export function markNoGrabLobbyShown(accountId: string, requestNo: string): void {
  if (!accountId || !requestNo) {
    return;
  }
  shownRequestKeys.add(requestKey(requestNo, accountId));
  markNoGrabLobbyHandled(requestNo, accountId);
  storage.set(historyKey(accountId), requestNo).catch(() => {
    // 写入失败时仍保留运行期间的状态。
  });
}

/** 仅测试用：重置模块级状态 */
export function resetNoGrabLobbyState(): void {
  handledRequestNos.clear();
  shownRequestKeys.clear();
  historyTasks.clear();
  firstObservedAtMs.clear();
  delayMsCache = null;
  delayRequest = null;
}

function toPositiveIntervalMs(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  }
  if (value && typeof value === "object" && "interval" in value) {
    return toPositiveIntervalMs((value as { interval: unknown }).interval);
  }
  return 0;
}

/**
 * 将配置中心原始值解析为正整数毫秒（对齐 PC 端 useCommonConfig.parsePositiveIntervalMs）：
 * 约定格式 `{"interval":30000}`，也兼容纯数字 / JSON 数字字符串；无效、空、≤0 一律返回 0。
 */
export function parsePositiveIntervalMs(raw: string | null | undefined): number {
  if (raw == null) return 0;
  const text = String(raw).trim();
  if (!text) return 0;
  try {
    return toPositiveIntervalMs(JSON.parse(text));
  } catch {
    return toPositiveIntervalMs(text);
  }
}

/** 拉取无人接单提示延时（毫秒）；未启用/失败回退默认值，应用生命周期内只请求一次 */
export function fetchNoGrabReminderDelay(): Promise<number> {
  if (delayMsCache != null) return Promise.resolve(delayMsCache);
  if (delayRequest) return delayRequest;
  delayRequest = (async () => {
    try {
      const response = await apiClient<{ code?: string; info?: string; data?: string | null }>(
        `/client/v1/commonConfig/public/get?key=${encodeURIComponent(NO_GRAB_REMINDER_DELAY_KEY)}`,
        { method: "GET", timeoutMs: 5000 },
      );
      if (response.code !== "SUCCESS") {
        throw new Error(response.info || "配置拉取失败");
      }
      const ms = parsePositiveIntervalMs(response.data ?? null);
      delayMsCache = ms > 0 ? ms : DEFAULT_NO_GRAB_REMINDER_DELAY_MS;
    } catch {
      delayMsCache = DEFAULT_NO_GRAB_REMINDER_DELAY_MS;
    }
    return delayMsCache;
  })().finally(() => {
    delayRequest = null;
  });
  return delayRequest;
}

/** 抢单列表里是否存在有效抢单（非 FAILED 即视为有人接单，对齐加价提醒口径） */
export function hasActiveGrab(grabs: QuickMatchGrabItem[]): boolean {
  return grabs.some((grab) => grab.grabStatus !== "FAILED");
}

/**
 * 到点时间（毫秒时间戳）：以 max(createTime, 首次观察时刻) + 延时计算。
 * createTime 缺失且无观察记录时返回 NaN（视作未到点，等下一轮轮询）。
 */
export function resolveNoGrabDueAtMs(
  detail: QuickMatchRequestDetail | null | undefined,
  delayMs: number,
  accountId = "",
): number {
  const createdMs = parseServerDateTime(detail?.createTime);
  const observedMs = detail ? firstObservedAtMs.get(requestKey(detail.requestNo, accountId)) : undefined;
  const baseMs = observedMs != null && Number.isFinite(observedMs)
    ? Math.max(createdMs, observedMs)
    : createdMs;
  if (!Number.isFinite(baseMs)) return Number.NaN;
  return baseMs + delayMs;
}

/** 仅老板本人发布且当前账号为该老板的需求可触发频道引导。 */
export function isOwnBuyerNoGrabRequest(
  detail: QuickMatchRequestDetail | null | undefined,
  accountId: string,
): boolean {
  return Boolean(accountId && detail?.publishType === "BUYER" && String(detail.buyerUserId || "") === accountId);
}

/** 用户自发的有效派单，本单未提示过、无人抢单且已到点时展示引导。 */
export function shouldShowNoGrabLobby(
  detail: QuickMatchRequestDetail | null | undefined,
  grabs: QuickMatchGrabItem[],
  delayMs: number,
  nowMs: number = Date.now(),
  accountId = "",
): boolean {
  if (!detail || !isOwnBuyerNoGrabRequest(detail, accountId) || !isQuickMatchActive(detail)
    || isNoGrabLobbyHandled(detail.requestNo, accountId) || hasActiveGrab(grabs)) {
    return false;
  }
  // 记录首次观察时刻：派单已发布一段时间后才进入匹配页时，从进页时刻重新起算
  const key = requestKey(detail.requestNo, accountId);
  if (!firstObservedAtMs.has(key)) {
    firstObservedAtMs.set(key, nowMs);
  }
  const dueAt = resolveNoGrabDueAtMs(detail, delayMs, accountId);
  return Number.isFinite(dueAt) && nowMs >= dueAt;
}

/** 全局宿主轮询决策结果 */
export type NoGrabLobbyEvaluation = "monitor" | "show" | "dismiss";

/**
 * 全局宿主（老板离开匹配页后接管监测）的单轮决策：
 * - dismiss：停止监测（派单结束/客服代发/已有人接单/本单已提示且弹窗已关闭）
 * - show：到点且本单未提示过，弹出引导
 * - monitor：继续轮询（未到点；或弹窗展示期间等待有人抢单自动收起）
 */
export function evaluateNoGrabLobby(
  detail: QuickMatchRequestDetail | null | undefined,
  grabs: QuickMatchGrabItem[],
  delayMs: number,
  dialogVisible: boolean,
  nowMs: number = Date.now(),
  accountId = "",
): NoGrabLobbyEvaluation {
  if (!detail || !isOwnBuyerNoGrabRequest(detail, accountId) || !isQuickMatchActive(detail) || hasActiveGrab(grabs)) {
    return "dismiss";
  }
  // 记录首次观察时刻：与页面本地逻辑共享同一计时基准，避免延迟进入时立即弹出
  const key = requestKey(detail.requestNo, accountId);
  if (!firstObservedAtMs.has(key)) {
    firstObservedAtMs.set(key, nowMs);
  }
  const dueAt = resolveNoGrabDueAtMs(detail, delayMs, accountId);
  const dueReached = Number.isFinite(dueAt) && nowMs >= dueAt;
  if (dueReached && !isNoGrabLobbyHandled(detail.requestNo, accountId)) {
    return "show";
  }
  if (isNoGrabLobbyHandled(detail.requestNo, accountId)) {
    return dialogVisible ? "monitor" : "dismiss";
  }
  return "monitor";
}
