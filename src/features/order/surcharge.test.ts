import { describe, expect, it } from "vitest";
import { addSurcharge, filterSurchargeInput, isValidSurcharge } from "./surcharge";
import { computeFreeStarAmount } from "./free-amount";
import { buildCreateOrderAction } from "@/features/mine/api/companion-order.payload";

describe("加价金额", () => {
  it("过滤中文、字母和粘贴的其他字符，保留小数输入及原有校验", () => {
    expect(filterSurchargeInput("中文")).toBe("");
    expect(filterSurchargeInput("加价12.34元")).toBe("12.34");
    expect(filterSurchargeInput("10.")).toBe("10.");
    expect(isValidSurcharge(filterSurchargeInput("10.123"))).toBe(false);
    expect(isValidSurcharge(filterSurchargeInput("10..2"))).toBe(false);
  });
  it("允许不加价，限制金额范围和精度", () => {
    expect(isValidSurcharge("", true)).toBe(true);
    for (const value of ["", "9.99", "1000000.01", "10.123", "-10", "1e2"]) {
      expect(isValidSurcharge(value)).toBe(false);
    }
    for (const value of ["10", "10.01", "1000000"]) {
      expect(isValidSurcharge(value)).toBe(true);
    }
    expect(addSurcharge(19.98, 10.01)).toBe(29.99);
  });

  it("直接下单将加价计入总额，无加价时不传字段", () => {
    const context = { serviceUserId: 1, clubId: 2, gameId: 3, gameLevelId: 4, gameModeName: "模式", gameLevelName: "等级", buyerUserId: 5 };
    const service = { companionServiceId: 6, name: "服务", price: 9.99 };
    expect(buildCreateOrderAction(context, service, 2, "", 10.01)).toMatchObject({ total: 29.99, surchargeAmount: 10.01 });
    expect(buildCreateOrderAction(context, service, 2, "")).not.toHaveProperty("surchargeAmount");
  });

  it("加价单免单按含加价总额的服务数量比例计算", () => {
    expect(computeFreeStarAmount({ quantity: 2, unitPrice: "10", totalPrice: "30", surchargeAmount: 10 }, 1)).toBe(15);
  });
});
