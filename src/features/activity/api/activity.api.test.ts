import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/core/network/api-client";
import {
  claimActivityCoupon,
  fetchActivityDetail,
  previewActivityMatch,
  publishActivity,
  useActivityCoupon,
} from "./activity.api";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));

afterEach(() => vi.clearAllMocks());

describe("秒杀活动详情接口", () => {
  it("详情接口不显式传 token（由 apiClient 按登录态自动附带），请求体为 {action:{activityCode}}", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: {} });

    await fetchActivityDetail("SECKILL001");

    expect(apiClient).toHaveBeenCalledWith("/client/v1/activity/detail", {
      method: "POST",
      body: { action: { activityCode: "SECKILL001" } },
      signal: undefined,
    });
  });

  it("映射详情字段：activityId 转字符串，金额转数字，股票数量不小于 0", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        activityId: 10086,
        activityCode: " SECKILL001 ",
        mainTitle: " 电竞陪玩秒杀 ",
        subTitle: "限时 5 折",
        displayTag: " 限时秒杀 ",
        actionText: " 马上抢 ",
        rules: "<p>活动规则</p>",
        startTime: "2026-10-20T10:00:00+08:00",
        endTime: "2026-10-20T12:00:00+08:00",
        serverTime: "2026-10-20T09:00:00+08:00",
        product: { originalPrice: "20.00", activityPrice: 9.9, billingUnitName: " 小时 " },
        stock: { remainingStock: 8 },
        buttonStatus: "ACTIVE",
        disabledReason: "  ",
      },
    });

    const detail = await fetchActivityDetail("SECKILL001");

    expect(detail).toEqual({
      activityId: "10086",
      activityCode: "SECKILL001",
      activityType: "ACTIVITY_BASED_DISPATCHING",
      mainTitle: "电竞陪玩秒杀",
      subTitle: "限时 5 折",
      displayTag: "限时秒杀",
      actionText: "马上抢",
      rules: "<p>活动规则</p>",
      startTime: "2026-10-20T10:00:00+08:00",
      endTime: "2026-10-20T12:00:00+08:00",
      serverTime: "2026-10-20T09:00:00+08:00",
      product: { originalPrice: 20, activityPrice: 9.9, billingUnitName: "小时" },
      remainingStock: 8,
      usableUserCouponId: null,
      buttonStatus: "ACTIVE",
      disabledReason: undefined,
    });
  });

  it("映射 activityType 与 usableUserCouponId", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        activityId: 30001,
        activityCode: "COUPON001",
        activityType: "ACTIVITY_COUPON_CLAIM",
        usableUserCouponId: 90001,
        buttonStatus: "ACTIVE",
      },
    });

    const detail = await fetchActivityDetail("COUPON001");

    expect(detail.activityType).toBe("ACTIVITY_COUPON_CLAIM");
    expect(detail.usableUserCouponId).toBe("90001");
  });

  it("displayTag/actionText 缺省时使用默认值，金额/库存缺失时兜底 0", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        activityId: "1",
        activityCode: "SECKILL001",
        mainTitle: "标题",
        subTitle: "",
        rules: "",
        product: null,
        stock: null,
        buttonStatus: "ACTIVE",
      },
    });

    const detail = await fetchActivityDetail("SECKILL001");

    expect(detail.displayTag).toBe("活动");
    expect(detail.actionText).toBe("立即参与");
    expect(detail.activityType).toBe("ACTIVITY_BASED_DISPATCHING");
    expect(detail.usableUserCouponId).toBeNull();
    expect(detail.product).toEqual({ originalPrice: 0, activityPrice: 0, billingUnitName: "" });
    expect(detail.remainingStock).toBe(0);
  });

  it("信封 code 非 SUCCESS 时抛出后端 info", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "FAILED", info: "活动不存在" });

    await expect(fetchActivityDetail("SECKILL001")).rejects.toThrow("活动不存在");
  });

  it.each([undefined, null])("成功包络 data 缺失（%j）时兜底抛错，不返回残缺数据", async (data) => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data });

    await expect(fetchActivityDetail("SECKILL001")).rejects.toThrow("活动信息加载失败");
  });
});

describe("参与活动（发布活动派单）接口", () => {
  it("需登录接口显式携带 token，请求体为 {action:{activityId}}", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: { requestNo: "REQ001", roomId: 9001, roomVersion: 3, expireTime: "2026-10-20T12:00:00+08:00" },
    });

    await publishActivity("10086", "token-abc");

    expect(apiClient).toHaveBeenCalledWith("/client/v1/activity/publish", {
      method: "POST",
      token: "token-abc",
      body: { action: { activityId: 10086 } },
      signal: undefined,
      suppressRealNameRedirect: true,
    });
  });

  it("映射发布结果，roomId/roomVersion 为空时保留 null", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: { requestNo: "REQ001", roomId: null, roomVersion: null, expireTime: "" },
    });

    expect(await publishActivity("1", "token-abc")).toEqual({
      requestNo: "REQ001",
      roomId: null,
      roomVersion: null,
      expireTime: "",
    });
  });

  it("requestNo 缺失视为发布失败，兜底抛错", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: {} });

    await expect(publishActivity("1", "token-abc")).rejects.toThrow("参与活动失败");
  });

  it("信封业务失败时抛出后端 info", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "NOT_LOGGED_IN", info: "请先登录" });

    await expect(publishActivity("1", "token-abc")).rejects.toThrow("请先登录");
  });
});

describe("领取活动优惠券接口", () => {
  it("需登录，请求体为 {action:{activityId}}，映射卡券字段", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        userCouponId: 90001,
        couponId: 20001,
        couponName: "三角洲护航秒杀优惠券",
        discountType: "FIXED_AMOUNT",
        discountValue: "690",
        paymentMethodCode: "DIAMOND",
        sourceType: "ACTIVITY",
        activityId: 30001,
        activityType: "ACTIVITY_COUPON_CLAIM",
        activityName: "秒杀夜",
        clubId: 101,
        clubName: "流沙",
        acquiredTime: "2026-11-23 12:00:00",
        validStartTime: "2026-11-23 12:00:00",
        validEndTime: "2026-11-26 12:00:00",
        status: "UNUSED",
        usable: true,
      },
    });

    const coupon = await claimActivityCoupon("30001", "token-abc");

    expect(apiClient).toHaveBeenCalledWith("/client/v1/activity/coupon/claim", {
      method: "POST",
      token: "token-abc",
      body: { action: { activityId: 30001 } },
      signal: undefined,
    });
    expect(coupon).toEqual({
      userCouponId: 90001,
      couponId: 20001,
      couponName: "三角洲护航秒杀优惠券",
      discountType: "FIXED_AMOUNT",
      discountValue: 690,
      paymentMethodCode: "DIAMOND",
      sourceType: "ACTIVITY",
      activityId: 30001,
      activityType: "ACTIVITY_COUPON_CLAIM",
      activityName: "秒杀夜",
      clubId: 101,
      clubName: "流沙",
      acquiredTime: "2026-11-23 12:00:00",
      validStartTime: "2026-11-23 12:00:00",
      validEndTime: "2026-11-26 12:00:00",
      status: "UNUSED",
      usable: true,
    });
  });

  it("userCouponId 缺失视为抢券失败", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: {} });

    await expect(claimActivityCoupon("1", "token-abc")).rejects.toThrow("抢券结果无效");
  });

  it("信封业务失败时抛出后端 info", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "FAILED", info: "优惠券已抢完" });

    await expect(claimActivityCoupon("1", "token-abc")).rejects.toThrow("优惠券已抢完");
  });
});

describe("活动需求预览接口", () => {
  it("传 userCouponId，映射预览字段", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        activityId: 30001,
        activityType: "ACTIVITY_COUPON_CLAIM",
        activityCode: "COUPON001",
        activityName: "秒杀夜",
        userCouponId: 90001,
        couponName: "优惠券",
        gameId: 6,
        gameName: "三角洲",
        gameModeId: 61,
        modeName: "烽火",
        gameLevelId: 62,
        levelName: "绝密",
        gameServiceId: 63,
        clubId: 101,
        clubName: "流沙",
        serviceName: "护航",
        quantity: 1,
        needVoice: true,
        originalPrice: 1680,
        discountAmount: 690,
        realPayAmount: 990,
      },
    });

    const preview = await previewActivityMatch({ userCouponId: 90001 }, "token-abc");

    expect(apiClient).toHaveBeenCalledWith("/client/v1/activity/match/preview", {
      method: "POST",
      token: "token-abc",
      body: { action: { userCouponId: 90001 } },
      signal: undefined,
    });
    expect(preview.userCouponId).toBe(90001);
    expect(preview.gameId).toBe(6);
    expect(preview.needVoice).toBe(true);
    expect(preview.realPayAmount).toBe(990);
  });

  it("activityId 与 userCouponId 都缺失时抛错", async () => {
    await expect(previewActivityMatch({}, "token-abc")).rejects.toThrow(
      "活动ID和用户优惠券ID不能同时为空",
    );
  });
});

describe("使用活动优惠券接口", () => {
  it("传 userCouponId 与 needVoice，映射发布结果", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        requestNo: "ACTIVITY_1",
        roomId: 123,
        roomVersion: 1,
        expireTime: "2026-11-23 18:00:00",
      },
    });

    const result = await useActivityCoupon(90001, true, "token-abc");

    expect(apiClient).toHaveBeenCalledWith("/client/v1/activity/coupon/use", {
      method: "POST",
      token: "token-abc",
      body: { action: { userCouponId: 90001, needVoice: true } },
      signal: undefined,
      suppressRealNameRedirect: true,
    });
    expect(result).toEqual({
      requestNo: "ACTIVITY_1",
      roomId: "123",
      roomVersion: 1,
      expireTime: "2026-11-23 18:00:00",
    });
  });

  it("信封业务失败时抛出后端 info", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "FAILED", info: "优惠券已失效" });

    await expect(useActivityCoupon(1, false, "token-abc")).rejects.toThrow("优惠券已失效");
  });
});
