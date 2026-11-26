import { describe, expect, it } from "vitest";
import { confirmCardRechargeDelivery, consumeCardRechargeDelivery, startCardRecharge } from "./card-recharge-return";
import { cardRechargeInput, getCardPaymentOptions, isCardPaymentAvailable } from "./panxiang-card";
import type { PanxiangCard } from "./panxiang-card.api";

const card: PanxiangCard = {
  cardId: "card-1",
  userCardId: "owned-1",
  cardName: "天涯明月刀专属",
  status: "ACTIVE",
  discountRate: 9.5,
  balance: 10,
};

describe("盼享卡续充", () => {
  it("只保留前十位数字", () => {
    expect(cardRechargeInput("12台34.567890123")).toBe("1234567890");
  });

  it("充值返回只消费本次已确认的到账结果一次", () => {
    const first = startCardRecharge();
    expect(consumeCardRechargeDelivery(first)).toBe(false);
    const second = startCardRecharge();
    confirmCardRechargeDelivery(first);
    expect(consumeCardRechargeDelivery(second)).toBe(false);
    const third = startCardRecharge();
    confirmCardRechargeDelivery(third);
    expect(consumeCardRechargeDelivery(third)).toBe(true);
    expect(consumeCardRechargeDelivery(third)).toBe(false);
  });
});

describe("盼享卡支付方式", () => {
  it("选卡数据保留卡内余额和服务端折扣文案", () => {
    const options = getCardPaymentOptions([
      { ...card, balance: "128.5", discountText: "下单享受9.5折优惠" },
    ], 20);

    expect(options[0]).toMatchObject({
      balance: 128.5,
      discountText: "下单享受9.5折优惠",
      payableAmount: 19,
    });
  });

  it("折扣文案缺失时使用卡片折扣率，折扣未知时不编造优惠", () => {
    const [withRate] = getCardPaymentOptions([{ ...card, discountText: "  ", discountRate: "9.50" }], 20);
    const [withoutRate] = getCardPaymentOptions([{ ...card, discountText: null, discountRate: null }], 20);

    expect(withRate.discountText).toBe("下单享受9.5折优惠");
    expect(withoutRate.discountText).toBeUndefined();
    expect(withoutRate.payableAmount).toBe(20);
  });

  it("保留余额不足的生效卡供展示，且不可作为可选方式", () => {
    const options = getCardPaymentOptions([card], 20);

    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({ balance: 10, payableAmount: 19 });
    expect(options.filter(isCardPaymentAvailable)).toEqual([]);
  });

  it("余额达到折后价即可使用，可用卡排在余额不足的卡前面", () => {
    const options = getCardPaymentOptions([
      { ...card, discountRate: 9.0 },
      { ...card, userCardId: "owned-2", balance: 19 },
      { ...card, userCardId: "expired-card", status: "INVALID" },
    ], 20);

    expect(options.map((option) => option.userCardId)).toEqual(["owned-2", "owned-1"]);
    expect(options.filter(isCardPaymentAvailable).map((option) => option.userCardId)).toEqual(["owned-2"]);
  });
});
