import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/core/network/api-client";
import { fetchGiftBalance, fetchGiftReceipts, fetchGiftWalletDetails, fetchPrivateGiftShop, GiftSendRejectedError, nextGiftPage, sendGift, sendPrivateGift } from "./gift.api";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));

const request = vi.mocked(apiClient);
const gift = { giftId: "9223372036854775807", name: "粉玫晶束", price: "300" };
const action = { giftId: gift.giftId, receiverId: "987654321012345678", quantity: 3, requestNo: "gift-request-1" };

beforeEach(() => request.mockReset());

describe("个人主页收礼记录的赠送场景", () => {
  it.each([
    ["VOICE_ROOM", "小明的语聊房", "小明的语聊房"],
    ["VOICE_ROOM", "频道大厅：哈哈电竞-接待大厅-接待房间A", "频道大厅：哈哈电竞-接待大厅-接待房间A"],
    ["VOICE_ROOM", "语聊房（房间信息已失效）", "语聊房（房间信息已失效）"],
    ["IM_PRIVATE", " 私聊（房外资料卡） ", "私聊（房外资料卡）"],
    ["NEW_SCENE", "活动赠礼", "活动赠礼"],
    [undefined, "个人主页", "个人主页"],
    ["VOICE_ROOM", undefined, "语聊房"],
    ["PERSONAL_HOME", null, "个人主页"],
    ["IM_PRIVATE", "", "私聊"],
    ["GIFT_MALL", "  ", "礼物商城"],
    ["NEW_SCENE", undefined, "礼物"],
  ])("场景 %s、接口描述 %s 显示为 %s", async (scene, sceneDescription, expected) => {
    request.mockResolvedValue({ code: "SUCCESS", data: { total: 1, records: [{
      senderId: "1001", giftId: "2001", giftName: "玫瑰", quantity: 2,
      sentAt: "2026-11-30 14:20:00", scene, sceneDescription,
    }] } });
    const page = await fetchGiftReceipts("token", 1);
    expect(page.records?.[0].source).toBe(expected);
  });

  it("采用接口场景描述时保留记录内容、分页及请求取消信号", async () => {
    request.mockResolvedValue({ code: "SUCCESS", data: { total: "41", records: [{
      senderId: "9223372036854775807", senderNickname: "赠送人", senderAvatar: "sender.png",
      giftId: "2001", giftName: "玫瑰", iconUrl: "rose.png", quantity: 2, diamondValue: "60",
      sentAt: "2026-11-30 14:20:00", scene: "VOICE_ROOM", sceneDescription: "频道大厅：俱乐部-大厅-房间A",
    }] } });
    const signal = new AbortController().signal;
    const page = await fetchGiftReceipts("token", 2, signal);
    expect(page).toEqual({ total: "41", records: [{
      id: "2:0:9223372036854775807:2001:2026-11-30 14:20:00",
      sender: { userId: "9223372036854775807", nickname: "赠送人", avatar: "sender.png" },
      gift: { giftId: "2001", name: "玫瑰", price: 0, iconUrl: "rose.png" },
      quantity: 2, value: 60, sentAt: new Date("2026-11-30T14:20:00").getTime(),
      source: "频道大厅：俱乐部-大厅-房间A",
    }] });
    expect(request).toHaveBeenCalledExactlyOnceWith("/client/v1/gift/wall/received/page", {
      method: "POST", token: "token", signal, body: { page: 2, pageSize: 20, action: {} },
    });
  });
});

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

  it.each([
    "该礼物当前未在此商店展示", "该礼物尚未配置有效售价", "礼物不存在",
    "礼物已下架", "礼物不可售", "礼物不可用", "当前礼物不支持购买",
  ])("将商店拒绝“%s”识别为礼物不可购买", async (info) => {
    request.mockResolvedValueOnce({ code: "FAILED", info });
    const error = await sendPrivateGift("token", action).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(GiftSendRejectedError);
    expect(error).toMatchObject({ message: info, giftUnavailable: true, insufficientBalance: false });
    expect(request).toHaveBeenCalledOnce();
  });

  it.each(["该礼物当前未在此商店展示", "该礼物尚未配置有效售价", "礼物不存在"])(
    "逐收礼人回执“%s”同样识别为礼物不可购买", async (reason) => {
      request.mockResolvedValueOnce({ code: "SUCCESS", data: { successCount: 0, results: [
        { receiverId: "71", status: "FAILED", reasonCode: "GIFT_REJECTED", reason },
      ] } });
      await expect(sendGift("token", {
        ...action, shopType: "ROOM", source: "ROOM_BAR", roomId: "88", receiverIds: ["71"],
      })).rejects.toMatchObject({ giftUnavailable: true, insufficientBalance: false, leftRecipientIds: [] });
    },
  );

  it.each(["送礼请求处理中，请稍后重试", "服务繁忙，请稍后重试"])(
    "不将“%s”当作礼物不可购买，保留未知结果核对", async (info) => {
      request.mockResolvedValueOnce({ code: "FAILED", info });
      const error = await sendPrivateGift("token", action).catch((failure: unknown) => failure);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(GiftSendRejectedError);
    },
  );

  it("其他业务拒绝仍保留原始原因，不标记礼物下架", async () => {
    request.mockResolvedValueOnce({ code: "FAILED", info: "钻石余额不足" });
    await expect(sendPrivateGift("token", action)).rejects.toMatchObject({ insufficientBalance: true, giftUnavailable: false });
    request.mockResolvedValueOnce({ code: "SUCCESS", data: { successCount: 0, results: [
      { reasonCode: "GIFT_REJECTED", reason: "不能给自己送礼" },
    ] } });
    await expect(sendPrivateGift("token", action)).rejects.toMatchObject({ message: "不能给自己送礼", giftUnavailable: false });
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
      { transactionType: "BAMBOO_EXCHANGE", transactionTypeDesc: "竹子兑换", sourceDescription: " ", remark: "竹子兑换钻石", amount: "-100.00", createTime: "2026-11-26T16:20:00" },
      { transactionType: "GIFT_REWARD_SETTLEMENT", transactionTypeDesc: "礼物结算到账", sourceDescription: " 礼物合计 6006 钻石，分成 60% ", remark: "收礼入账", amount: "3603.60", createTime: "2026-11-26T16:10:00" },
    ] } });
    const page = await fetchGiftWalletDetails("token", "BAMBOO", "ALL", 1);
    expect(page).toEqual({ total: 3, records: [
      { type: "BAMBOO_EXCHANGE", typeLabel: "竹子兑换", sourceInfo: "竹子兑换钻石", direction: "EXPENSE", amountChange: "-100.00", time: "2026-11-26T16:20:00" },
      { type: "GIFT_REWARD_SETTLEMENT", typeLabel: "礼物结算到账", sourceInfo: "礼物合计 6006 钻石，分成 60%", direction: "INCOME", amountChange: "3603.60", time: "2026-11-26T16:10:00" },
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

  it("钻石流水保留 PC 接口返回的礼物来源，缺少来源时保留空值", async () => {
    request.mockResolvedValue({ code: "SUCCESS", data: { total: 2, records: [
      { transactionType: "GIFT_EXPENSE", transactionTypeDesc: "送礼支出", sourceDescription: "私聊送出玫瑰 ×2", amount: "-6", createTime: "2026-11-26T16:00:00" },
      { transactionType: "PAY", transactionTypeDesc: "订单支付", sourceDescription: null, remark: " ", amount: "-9", createTime: "2026-11-26T15:00:00" },
    ] } });
    const signal = new AbortController().signal;
    await expect(fetchGiftWalletDetails("token", "DIAMOND", "EXPENSE", 1, signal)).resolves.toEqual({
      total: 2, records: [
        { type: "GIFT_EXPENSE", typeLabel: "送礼支出", sourceInfo: "私聊送出玫瑰 ×2", direction: "EXPENSE", amountChange: "-6", time: "2026-11-26T16:00:00" },
        { type: "PAY", typeLabel: "订单支付", sourceInfo: undefined, direction: "EXPENSE", amountChange: "-9", time: "2026-11-26T15:00:00" },
      ],
    });
    expect(request).toHaveBeenCalledExactlyOnceWith("/client/v1/pay/chargeRecords", {
      method: "POST", token: "token", signal,
      body: { page: 1, pageSize: 20, action: { direction: "EXPENSE" } },
    });
  });

  it.each(["DIAMOND", "BAMBOO"] as const)("%s 明细透传关联订单号，保留长单号和前导零", async (currency) => {
    request.mockResolvedValue({ code: "SUCCESS", data: { total: 4, records: [
      { relatedOrderNo: " DJ20261203153050019840 ", amount: "-9" },
      { relatedOrderNo: "000123456789012345678901234567890", amount: "10" },
      { relatedOrderNo: null, amount: "3" },
      { relatedOrderNo: " ", amount: "-2" },
    ] } });
    const page = await fetchGiftWalletDetails("token", currency, "ALL", 1);
    expect(page.records?.map((entry) => entry.orderNo)).toEqual([
      "DJ20261203153050019840",
      "000123456789012345678901234567890",
      undefined,
      undefined,
    ]);
  });
});

it("房间全失败保留离房错误码对应的用户，私聊不套用离房限制", async () => {
  const response = { code: "SUCCESS", data: { successCount: 0, results: [
    { receiverId: "71", status: "FAILED", reasonCode: "RECEIVER_LEFT_ROOM", reason: "收礼人已离开房间" },
    { receiverId: "unrequested", status: "FAILED", reasonCode: "RECEIVER_LEFT_ROOM" },
  ] } };
  request.mockResolvedValue(response);
  const body = { ...action, shopType: "ROOM" as const, source: "ROOM_BAR" as const, roomId: "88", receiverIds: ["71"] };
  await expect(sendGift("token", body)).rejects.toMatchObject({ leftRecipientIds: ["71"] });
  await expect(sendGift("token", { ...body, shopType: "IM", source: "IM_SESSION" })).rejects.toMatchObject({ leftRecipientIds: [] });
});

it("部分离房保留成功订单和失败对象，不把其他失败或成功订单当成离房", async () => {
  request.mockResolvedValue({ code: "SUCCESS", data: { successCount: 1, results: [
    { receiverId: "71", status: "SETTLED", orderId: "order-71", reasonCode: "RECEIVER_LEFT_ROOM" },
    { receiverId: "72", status: "FAILED", reasonCode: "RECEIVER_LEFT_ROOM", reason: "收礼人已离开房间" },
    { receiverId: "73", status: "FAILED", reasonCode: "GIFT_REJECTED", reason: "余额不足" },
  ] } });
  const result = await sendGift("token", { ...action, shopType: "ROOM", source: "ROOM_BAR", roomId: "88", receiverIds: ["71", "72", "73"] });
  expect([...result]).toEqual([["71", "order-71"]]);
  expect(result.leftRecipientIds).toEqual(["72"]);
});
