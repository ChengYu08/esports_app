import { describe, expect, it } from "vitest";
import { formatQuickMatchRoomSharePrices } from "./quick-match-room-share-presentation";

describe("原始派单价格快照展示", () => {
  it.each([
    ["HOUR", "小时", "时长"],
    ["ROUND", "局", "数量"],
    ["SERVICE", "次", "数量"],
  ])("按 %s 基础单位渲染", (billingUnitCode, unit, label) => {
    const result = formatQuickMatchRoomSharePrices({ maleUnitPrice: 100, femaleUnitPrice: 100, quantity: 2, billingUnitCode });
    expect(result.unitPriceText).toBe(`100钻石/${unit}`);
    expect(result.quantityText).toBe(`2${unit}`);
    expect(result.quantityLabel).toBe(label);
    expect(result.totalAmountText).toBe("200");
  });
  it("不限性别时展示男女价格区间，指定性别时只展示对应单价", () => {
    const snapshot = { maleUnitPrice: "100.50", femaleUnitPrice: 200, quantity: 2, billingUnitCode: "ROUND" };
    expect(formatQuickMatchRoomSharePrices(snapshot).unitPriceText).toBe("100.5～200钻石/局");
    expect(formatQuickMatchRoomSharePrices(snapshot).totalAmountText).toBe("201～400");
    expect(formatQuickMatchRoomSharePrices({ ...snapshot, genderRequirement: "MALE" }).totalAmountText).toBe("201");
    expect(formatQuickMatchRoomSharePrices({ ...snapshot, genderRequirement: "FEMALE" }).totalAmountText).toBe("400");
  });
  it("活动实付及加价独立展示，实付为零时不回退原价", () => {
    const result = formatQuickMatchRoomSharePrices({ maleUnitPrice: 1680, femaleUnitPrice: 1680, quantity: 1,
      billingUnitCode: "SERVICE", realPayAmount: 0, discountAmount: "1680.00", surchargeAmount: "0.30" });
    expect(result.unitPriceText).toBe("1680钻石/次");
    expect(result.discountText).toBe("1680钻石");
    expect(result.surchargeText).toBe("0.3钻石/人");
    expect(result.totalAmountText).toBe("0.3");
  });
  it("缺失、非法金额不会被展示为虚构的零单价", () => {
    expect(formatQuickMatchRoomSharePrices({}).unitPriceText).toBe("—");
    expect(formatQuickMatchRoomSharePrices({ maleUnitPrice: "错误", femaleUnitPrice: Infinity }).totalAmountText).toBe("—");
    expect(formatQuickMatchRoomSharePrices({ maleUnitPrice: 0.1, quantity: 1, surchargeAmount: 0.2 }).totalAmountText).toBe("0.3");
  });
});
