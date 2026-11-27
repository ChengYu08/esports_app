import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/core/network/api-client";
import { fetchGiftBalance, fetchGiftWalletDetails, fetchPrivateGiftShop, GiftSendRejectedError, nextGiftPage, sendGift, sendPrivateGift } from "./gift.api";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));

const request = vi.mocked(apiClient);
const gift = { giftId: "9223372036854775807", name: "粉玫晶束", price: "300" };
const action = { giftId: gift.giftId, receiverId: "987654321012345678", quantity: 3, requestNo: "gift-request-1" };

beforeEach(() => request.mockReset());

describe("私聊礼物接口", () => {
  it("保留服务端礼物顺序和数量档位，去除分类内的重复礼物", async () => {
    request.mockResolvedValue({
      code: "SUCCESS",
      data: {
        enabled: true,
        quickQuantities: [3, 1, 99, 10000],
        categories: [
          { categoryId: "9", name: "推荐", gifts: [gift, gift, { giftId: "2", name: "星星", price: "100" }] },
          { categoryId: "3", name: "精选", gifts: [gift] },
          { categoryId: "5", name: "隐藏", visible: false, gifts: [gift] },
        ],
      },
    });
    await expect(fetchPrivateGiftShop("token")).resolves.toEqual({
      enabled: true,
      quantities: [3, 1, 99],
      categories: [
        { categoryId: "9", name: "推荐", gifts: [{ ...gift, price: 300 }, { giftId: "2", name: "星星", price: 100 }] },
        { categoryId: "3", name: "精选", gifts: [{ ...gift, price: 300 }] },
      ],
    });
    expect(request).toHaveBeenCalledWith("/client/v1/gift/shop?shopType=IM", { token: "token" });
  });

  it("读取带小数的钻石余额", async () => {
    request.mockResolvedValue({ code: "SUCCESS", data: { diamondBalance: "299.80" } });
    await expect(fetchGiftBalance("token")).resolves.toBe(299.8);
  });

  it("使用当前会话收礼人以及同一个幂等请求号", async () => {
    request.mockResolvedValue({ code: "SUCCESS", data: { successCount: 1, results: [{ orderId: "90" }] } });
    await expect(sendPrivateGift("token", action)).resolves.toBe("90");
    expect(request).toHaveBeenCalledWith("/client/v1/gift/send", {
      method: "POST",
      token: "token",
      body: { action: { shopType: "IM", source: "IM_SESSION", giftId: gift.giftId, receiverIds: [action.receiverId], quantity: 3, requestNo: action.requestNo } },
    });
  });

  it("区分逐收礼人的业务拒绝和结果未知", async () => {
    request.mockResolvedValueOnce({ code: "SUCCESS", data: { successCount: 0, results: [{ reason: "钻石余额不足" }] } });
    await expect(sendPrivateGift("token", action)).rejects.toMatchObject({ insufficientBalance: true });
    request.mockResolvedValueOnce({ code: "SUCCESS", data: { successCount: 1, results: [] } });
    const error = await sendPrivateGift("token", action).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(GiftSendRejectedError);
  });
});


it("房间多选只返回实际送达的收礼人，并提交后端房间 ID", async () => {
  request.mockResolvedValue({ code: "SUCCESS", data: { successCount: 1, results: [
    { receiverId: "71", status: "CREATED", orderId: "90" },
    { receiverId: "72", status: "FAILED", reason: "用户已离开房间" },
  ] } });
  const roomAction = {
    shopType: "ROOM", source: "ROOM_MEMBER_CARD", roomId: "88",
    ...action, receiverIds: ["71", "72"],
  } as const;
  const body = { ...roomAction, receiverIds: [...roomAction.receiverIds] };
  await expect(sendGift("token", body)).resolves.toEqual(new Map([["71", "90"]]));
  expect(request).toHaveBeenCalledWith("/client/v1/gift/send", { method: "POST", token: "token", body: { action: body } });
});

it("陪玩主页跳入私聊后首次送礼使用主页来源", async () => {
  request.mockResolvedValue({ code: "SUCCESS", data: { successCount: 1, results: [{ receiverId: action.receiverId, orderId: "91" }] } });
  await expect(sendPrivateGift("token", { ...action, source: "PERSONAL_HOME" })).resolves.toBe("91");
  expect(request.mock.calls[0]?.[1]?.body).toMatchObject({ action: { source: "PERSONAL_HOME", shopType: "IM" } });
});

describe("钱包明细与 PC 的可用竹子口径一致", () => {
  it.each(["ALL", "INCOME", "EXPENSE"] as const)("竹子 %s 筛选使用服务端已排除待结算的分页接口", async (direction) => {
    request.mockResolvedValue({ code: "SUCCESS", data: { total: 0, records: [] } });
    const signal = new AbortController().signal;
    await expect(fetchGiftWalletDetails("token", "BAMBOO", direction, 2, signal)).resolves.toEqual({ total: 0, records: [] });
    expect(request).toHaveBeenCalledExactlyOnceWith("/client/v1/companion/wallet/detail/page", {
      method: "POST", token: "token", signal, body: { page: 2, pageSize: 20, action: { direction } },
    });
  });

  it("保留已结算收入、兑换支出的金额方向和服务端分页总数", async () => {
    request.mockResolvedValue({ code: "SUCCESS", data: { total: 3, records: [
      { transactionType: "BAMBOO_EXCHANGE", transactionTypeDesc: "竹子兑换", amount: "-100.00", createTime: "2026-11-26T16:20:00" },
      { transactionType: "GIFT_REWARD_SETTLEMENT", transactionTypeDesc: "礼物结算到账", amount: "3603.60", createTime: "2026-11-26T16:10:00" },
    ] } });
    const page = await fetchGiftWalletDetails("token", "BAMBOO", "ALL", 1);
    expect(page).toEqual({ total: 3, records: [
      { type: "BAMBOO_EXCHANGE", typeLabel: "竹子兑换", sourceInfo: "竹子兑换", direction: "EXPENSE", amountChange: "-100.00", time: "2026-11-26T16:20:00" },
      { type: "GIFT_REWARD_SETTLEMENT", typeLabel: "礼物结算到账", sourceInfo: "礼物结算到账", direction: "INCOME", amountChange: "3603.60", time: "2026-11-26T16:10:00" },
    ] });
    expect(nextGiftPage(page, [page])).toBe(2);
    const last = { total: 3, records: [page.records![1]] };
    expect(nextGiftPage(last, [page, last])).toBeUndefined();
  });

  it("只有待结算竹子时使用空明细，不回退查询包含待结算的接口", async () => {
    request.mockResolvedValueOnce({ code: "SUCCESS", data: { total: 0, records: [] } });
    const page = await fetchGiftWalletDetails("token", "BAMBOO", "ALL", 1);
    expect(page.records).toEqual([]);
    expect(nextGiftPage(page, [page])).toBeUndefined();
    expect(request).toHaveBeenCalledOnce();
    request.mockReset().mockResolvedValueOnce({ code: "FAILED", info: "明细暂时不可用" });
    await expect(fetchGiftWalletDetails("token", "BAMBOO", "ALL", 1)).rejects.toThrow("明细暂时不可用");
    expect(request).toHaveBeenCalledOnce();
  });

  it("钻石明细沿用原接口和收支字段", async () => {
    const data = { total: 1, records: [{ type: "GIFT_EXPENSE", direction: "EXPENSE", amountChange: "6", time: "2026-11-26T16:00:00" }] };
    request.mockResolvedValue({ code: "SUCCESS", data });
    await expect(fetchGiftWalletDetails("token", "DIAMOND", "EXPENSE", 1)).resolves.toEqual(data);
    expect(request).toHaveBeenCalledExactlyOnceWith("/client/v1/gift/wallet/detail/page", {
      method: "POST", token: "token", signal: undefined,
      body: { page: 1, pageSize: 20, action: { currency: "DIAMOND", direction: "EXPENSE" } },
    });
  });
});
