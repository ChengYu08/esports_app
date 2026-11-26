import { describe, expect, it } from "vitest";
import { proxyBillingLabel, proxyBillingValue, proxyItemTitle, proxyOrderStatus } from "./proxy-order-presentation";
import type { ProxyOrderRecord } from "./proxy-order.api";

const record: ProxyOrderRecord = {
  bizNo: "1", dispatchType: "DESIGNATED", status: "CONVERTED",
  amount: 10, createTime: "2026-11-25 12:00:00", expireTime: "2026-11-25 12:05:00",
  buyerUserId: "2", quickMatchRequestNo: null,
};

describe("派单记录展示", () => {
  it("只将交易已支付的记录归入已支付", () => {
    expect(proxyOrderStatus(record, 0)).toEqual({ label: "已下单", filter: "all" });
    expect(proxyOrderStatus({ ...record, status: "PAID" }, Date.now()).filter).toBe("paid");
    expect(proxyOrderStatus({ ...record, dispatchType: "MATCH", status: "ORDERED" }, 0).filter).toBe("all");
  });
  it("识别匹配、取消、过期和北京时间截止时刻", () => {
    const matching = { ...record, dispatchType: "MATCH" as const, status: "MATCHING" };
    expect(proxyOrderStatus(matching, Date.parse("2026-11-25T04:04:00Z")).filter).toBe("matching");
    expect(proxyOrderStatus(matching, Date.parse("2026-11-25T04:05:00Z")).filter).toBe("expired");
    expect(proxyOrderStatus({ ...matching, status: "CANCELLED" }, 0).filter).toBe("cancelled");
    expect(proxyOrderStatus({ ...matching, status: "EXPIRED" }, 0).filter).toBe("expired");
  });
  it("根据计费单位显示对应维度", () => {
    expect(["小时", "局", "次", undefined].map(proxyBillingLabel)).toEqual(["时长", "对局数", "次数", "计费"]);
    expect(proxyBillingValue(1, "局")).toBe("1 局");
    expect(proxyBillingValue(1, "小时")).toBe("1 小时");
    expect(proxyBillingValue(1)).toBe("1（单位未提供）");
    expect(proxyBillingValue(null, "局")).toBe("-");
  });
  it("明细标题取「游戏/模式」，缺字段时从展示名拆前两段", () => {
    expect(proxyItemTitle({ gameName: "三角洲行动", modeName: "绝密护航" })).toBe("三角洲行动/绝密护航");
    expect(proxyItemTitle({ displayName: "三角洲行动 / 绝密护航 / 航天基地 / 陪玩服务" })).toBe("三角洲行动/绝密护航");
    // 不足四段时不硬拆，原样拼接展示
    expect(proxyItemTitle({ displayName: "游戏 / 模式" })).toBe("游戏/模式");
    expect(proxyItemTitle({ displayName: "自定义服务" })).toBe("自定义服务");
    expect(proxyItemTitle({ gameName: "仅游戏" })).toBe("仅游戏");
    expect(proxyItemTitle({})).toBeNull();
    expect(proxyItemTitle({ displayName: "  " })).toBeNull();
  });
});
