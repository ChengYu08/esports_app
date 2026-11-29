import { beforeEach, describe, expect, it, vi } from "vitest";

import type { QuickMatchGrabItem, QuickMatchRequestDetail } from "./api/match.types";
import {
  DEFAULT_NO_GRAB_REMINDER_DELAY_MS,
  evaluateNoGrabLobby,
  fetchNoGrabReminderDelay,
  hasActiveGrab,
  isNoGrabLobbyHandled,
  markNoGrabLobbyHandled,
  parsePositiveIntervalMs,
  resetNoGrabLobbyState,
  resolveNoGrabDueAtMs,
  shouldShowNoGrabLobby,
} from "./no-grab-lobby-reminder";

const mocks = vi.hoisted(() => ({
  configData: null as string | null,
  configError: null as Error | null,
  configCalls: 0,
}));

vi.mock("@/core/network/api-client", () => ({
  apiClient: vi.fn(async () => {
    mocks.configCalls += 1;
    if (mocks.configError) throw mocks.configError;
    return { code: "SUCCESS", data: mocks.configData };
  }),
}));

function buildDetail(overrides: Partial<QuickMatchRequestDetail> = {}): QuickMatchRequestDetail {
  return {
    requestNo: "QM1",
    status: "MATCHING",
    createTime: "2026-11-28 12:00:00",
    publishSource: "ACTIVITY",
    ...overrides,
  };
}

const createTimeMs = new Date("2026-11-28T04:00:00Z").getTime();

function grab(status?: QuickMatchGrabItem["grabStatus"]): QuickMatchGrabItem {
  return { id: "g1", nickname: "陪玩", sex: 1, grabStatus: status };
}

describe("parsePositiveIntervalMs", () => {
  it("解析对象格式 {\"interval\":15000}", () => {
    expect(parsePositiveIntervalMs('{"interval":15000}')).toBe(15000);
  });

  it("解析纯数字 JSON", () => {
    expect(parsePositiveIntervalMs("20000")).toBe(20000);
  });

  it("解析数字字符串", () => {
    expect(parsePositiveIntervalMs('"30000"')).toBe(30000);
  });

  it("空值返回 0", () => {
    expect(parsePositiveIntervalMs(null)).toBe(0);
    expect(parsePositiveIntervalMs("")).toBe(0);
    expect(parsePositiveIntervalMs("   ")).toBe(0);
  });

  it("非法值与 ≤0 返回 0", () => {
    expect(parsePositiveIntervalMs("abc")).toBe(0);
    expect(parsePositiveIntervalMs("0")).toBe(0);
    expect(parsePositiveIntervalMs("-1000")).toBe(0);
    expect(parsePositiveIntervalMs('{"interval":-5}')).toBe(0);
  });
});

describe("hasActiveGrab", () => {
  it("空列表视为无人接单", () => {
    expect(hasActiveGrab([])).toBe(false);
  });

  it("全部 FAILED 视为无人接单", () => {
    expect(hasActiveGrab([grab("FAILED"), grab("FAILED")])).toBe(false);
  });

  it("存在非 FAILED 即有人接单", () => {
    expect(hasActiveGrab([grab("GRABBED")])).toBe(true);
    expect(hasActiveGrab([grab(undefined)])).toBe(true);
    expect(hasActiveGrab([grab("FAILED"), grab("SUCCESS")])).toBe(true);
  });
});

describe("resolveNoGrabDueAtMs", () => {
  beforeEach(() => {
    resetNoGrabLobbyState();
  });

  it("按 createTime + 延时计算到点时间", () => {
    const detail = buildDetail();
    expect(resolveNoGrabDueAtMs(detail, 15000)).toBe(createTimeMs + 15000);
  });

  it("延迟进入时以首次观察时刻重新起算", () => {
    const detail = buildDetail();
    const enteredAt = createTimeMs + 60000;
    shouldShowNoGrabLobby(detail, [], 15000, enteredAt); // 记录首次观察时刻
    expect(resolveNoGrabDueAtMs(detail, 15000)).toBe(enteredAt + 15000);
  });

  it("createTime 缺失返回 NaN", () => {
    expect(resolveNoGrabDueAtMs(buildDetail({ createTime: "" }), 15000)).toBe(NaN);
    expect(resolveNoGrabDueAtMs(null, 15000)).toBe(NaN);
  });
});

describe("fetchNoGrabReminderDelay", () => {
  beforeEach(() => {
    resetNoGrabLobbyState();
    mocks.configData = null;
    mocks.configError = null;
    mocks.configCalls = 0;
  });

  it("配置中心有值时使用配置值", async () => {
    mocks.configData = '{"interval":20000}';
    await expect(fetchNoGrabReminderDelay()).resolves.toBe(20000);
  });

  it("未启用（data 为空）回退默认 15 秒", async () => {
    mocks.configData = null;
    await expect(fetchNoGrabReminderDelay()).resolves.toBe(DEFAULT_NO_GRAB_REMINDER_DELAY_MS);
  });

  it("请求失败回退默认 15 秒", async () => {
    mocks.configError = new Error("network");
    await expect(fetchNoGrabReminderDelay()).resolves.toBe(DEFAULT_NO_GRAB_REMINDER_DELAY_MS);
  });

  it("应用生命周期内只请求一次（缓存）", async () => {
    mocks.configData = "30000";
    await fetchNoGrabReminderDelay();
    await fetchNoGrabReminderDelay();
    expect(mocks.configCalls).toBe(1);
  });
});

describe("shouldShowNoGrabLobby", () => {
  beforeEach(() => {
    resetNoGrabLobbyState();
  });

  it("活动派单到点且无人抢单时提示", () => {
    const detail = buildDetail();
    // 首次观察时刻开始计时：观察时已过 15 秒（createTimeMs + 15000），仍需要再等一个延时
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 15000)).toBe(false);
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 15000 + 15000)).toBe(true);
  });

  it("未到点不提示", () => {
    const detail = buildDetail();
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 14999)).toBe(false);
  });

  it("有人抢单不提示", () => {
    const detail = buildDetail();
    expect(shouldShowNoGrabLobby(detail, [grab("GRABBED")], 15000, createTimeMs + 15000)).toBe(false);
  });

  it("非活动派单不提示（普通派单）", () => {
    const detail = buildDetail({ publishSource: "QUICK_MATCH" });
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 15000)).toBe(false);
  });

  it("旧数据缺省 publishSource 但 activityCode 非空仍视为活动派单", () => {
    const detail = buildDetail({ publishSource: undefined, activityCode: "SECKILL_001" });
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 15000)).toBe(false);
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 15000 + 15000)).toBe(true);
  });

  it("同一需求只提示一次", () => {
    const detail = buildDetail();
    const enteredAt = createTimeMs + 60000;
    expect(shouldShowNoGrabLobby(detail, [], 15000, enteredAt)).toBe(false);
    expect(shouldShowNoGrabLobby(detail, [], 15000, enteredAt + 15000)).toBe(true);
    markNoGrabLobbyHandled(detail.requestNo);
    expect(shouldShowNoGrabLobby(detail, [], 15000, enteredAt + 15000)).toBe(false);
    expect(isNoGrabLobbyHandled(detail.requestNo)).toBe(true);
  });

  it("延迟进入：派单已发布 60 秒才进入，从进入时刻重新起算 15 秒", () => {
    const detail = buildDetail();
    const enteredAt = createTimeMs + 60000;
    expect(shouldShowNoGrabLobby(detail, [], 15000, enteredAt)).toBe(false);
    expect(shouldShowNoGrabLobby(detail, [], 15000, enteredAt + 14999)).toBe(false);
    expect(shouldShowNoGrabLobby(detail, [], 15000, enteredAt + 15000)).toBe(true);
  });

  it("createTime 缺失不提示", () => {
    const detail = buildDetail({ createTime: "" });
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 15000)).toBe(false);
    expect(shouldShowNoGrabLobby(detail, [], 15000, createTimeMs + 15000 + 15000)).toBe(false);
  });

  it("detail 为空不提示", () => {
    expect(shouldShowNoGrabLobby(null, [], 15000, createTimeMs + 15000)).toBe(false);
  });

  it("默认延时常量对齐 PC 端 30 秒", () => {
    expect(DEFAULT_NO_GRAB_REMINDER_DELAY_MS).toBe(30000);
  });
});

describe("evaluateNoGrabLobby", () => {
  beforeEach(() => {
    resetNoGrabLobbyState();
  });

  it("detail 为空停止监测", () => {
    expect(evaluateNoGrabLobby(null, [], 15000, false)).toBe("dismiss");
  });

  it("派单已非活跃（非 MATCHING）停止监测", () => {
    const detail = buildDetail({ status: "CANCELLED" });
    expect(evaluateNoGrabLobby(detail, [], 15000, false, createTimeMs + 15000)).toBe("dismiss");
  });

  it("非活动派单停止监测", () => {
    const detail = buildDetail({ publishSource: "QUICK_MATCH" });
    expect(evaluateNoGrabLobby(detail, [], 15000, false, createTimeMs + 15000)).toBe("dismiss");
  });

  it("已有人接单停止监测（弹窗开着也会被宿主收起）", () => {
    const detail = buildDetail();
    expect(evaluateNoGrabLobby(detail, [grab("GRABBED")], 15000, true, createTimeMs + 15000)).toBe("dismiss");
    expect(evaluateNoGrabLobby(detail, [grab("GRABBED")], 15000, false, createTimeMs + 15000)).toBe("dismiss");
  });

  it("无人抢单未到点继续监测", () => {
    const detail = buildDetail();
    expect(evaluateNoGrabLobby(detail, [], 15000, false, createTimeMs + 14999)).toBe("monitor");
  });

  it("到点且未提示过时弹出", () => {
    const detail = buildDetail();
    // 首次观察开始计时：观察时已过 60 秒，仍需再等一个延时才弹
    expect(evaluateNoGrabLobby(detail, [], 15000, false, createTimeMs + 60000)).toBe("monitor");
    expect(evaluateNoGrabLobby(detail, [], 15000, false, createTimeMs + 60000 + 14999)).toBe("monitor");
    expect(evaluateNoGrabLobby(detail, [], 15000, false, createTimeMs + 60000 + 15000)).toBe("show");
  });

  it("已提示且弹窗展示期间继续监测（等有人抢单自动收起）", () => {
    const detail = buildDetail();
    markNoGrabLobbyHandled(detail.requestNo);
    expect(evaluateNoGrabLobby(detail, [], 15000, true, createTimeMs + 15000)).toBe("monitor");
  });

  it("已提示且弹窗已关闭停止监测（每单一次已消费）", () => {
    const detail = buildDetail();
    markNoGrabLobbyHandled(detail.requestNo);
    expect(evaluateNoGrabLobby(detail, [], 15000, false, createTimeMs + 15000)).toBe("dismiss");
  });
});
