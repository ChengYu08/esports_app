import { describe, expect, it } from "vitest";
import { multiCompanionNeedSelect, requiresMultiCompanionTeam } from "./multi-companion";

describe("一单多陪接单前选人", () => {
  it("单陪直接接单，多陪必须选人", () => {
    expect(requiresMultiCompanionTeam({ multiCompanion: false })).toBe(false);
    expect(requiresMultiCompanionTeam({})).toBe(false);
    expect(requiresMultiCompanionTeam({ multiCompanion: true })).toBe(true);
  });
  it("人数等于订单快照总人数减去当前主陪", () => {
    expect(multiCompanionNeedSelect({ multiCompanionCount: 4 })).toBe(3);
    expect(multiCompanionNeedSelect({ multiCompanionCount: 2 })).toBe(1);
  });
  it.each([undefined, null, 0, 1, -1, 2.5, NaN, Infinity])("人数异常 %s 阻止接单", (count) => {
    expect(() => multiCompanionNeedSelect({ multiCompanionCount: count })).toThrow("人数信息异常");
  });
});
