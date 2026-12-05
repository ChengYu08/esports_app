import { describe, expect, it } from "vitest";
import type { QuickMatchRequestDetail } from "./api/match.types";
import { canRaiseMatchPrice, matchSurchargeEstimate } from "./match-surcharge";

const now = Date.parse("2026-12-05T10:00:00+08:00");
const detail: QuickMatchRequestDetail = {
  requestNo: "request",
  status: "MATCHING",
  publishType: "RECEPTION",
  buyerUserId: "1",
  dispatcherUserId: "2",
  expireTime: "2026-12-05T10:05:00+08:00",
  quantity: 2,
  maleUnitPrice: 50,
  femaleUnitPrice: 60,
  surchargeAmount: 20.25,
};

describe("代客匹配加价", () => {
  it("只允许有效普通派单的老板和代派人加价", () => {
    expect(canRaiseMatchPrice(detail, 1, now)).toBe(true);
    expect(canRaiseMatchPrice(detail, 2, now)).toBe(true);
    expect(canRaiseMatchPrice(detail, 3, now)).toBe(false);
    expect(canRaiseMatchPrice({ ...detail, publishType: "BUYER" }, 2, now)).toBe(false);
    expect(canRaiseMatchPrice({ ...detail, publishSource: "ACTIVITY" }, 1, now)).toBe(false);
    expect(canRaiseMatchPrice({ ...detail, status: "ORDERED" }, 1, now)).toBe(false);
    expect(canRaiseMatchPrice(detail, 2, now + 5 * 60_000)).toBe(false);
  });

  it("预估按每位陪玩加一次且保留小数，优先使用抢单陪玩报价", () => {
    expect(matchSurchargeEstimate(detail, [])).toBe("120.25～140.25");
    expect(matchSurchargeEstimate({ ...detail, genderRequirement: 2 }, [])).toBe("140.25");
    expect(matchSurchargeEstimate(detail, [
      { id: "a", nickname: "A", sex: 1 },
      { id: "b", nickname: "B", sex: 2, unitPrice: 65 },
    ])).toBe("270.5");
    expect(matchSurchargeEstimate({ ...detail, maleUnitPrice: undefined, femaleUnitPrice: undefined }, [])).toBeNull();
  });
});
