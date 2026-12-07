import { describe, expect, it } from "vitest";

import type { BackpackEntry } from "./api/backpack.api";
import {
  applyBackpackWear,
  BADGE_WEAR_LIMIT_MESSAGE,
  buildBadgeWearPlan,
  filterBackpackRecords,
  formatBackpackDate,
  getBackpackValidityPeriod,
  getBackpackValidityText,
  MAX_BADGE_WEAR_COUNT,
  moveBackpackId,
  resolveGrantedPropCategory,
  sortBackpackByOrder,
  toBackpackItem,
  toBackpackRecord,
  type BackpackItem,
} from "./backpack";

/** 2026-11-28 12:00:00（北京时间） */
const NOW = Date.UTC(2026, 10, 28, 4, 0, 0);
/** 距 NOW 指定时长的结束时间，输出服务端格式 "yyyy-MM-dd HH:mm:ss"（北京时间） */
function endsIn(days: number, hours: number, minutes = 0): string {
  const offset = ((days * 24 + hours) * 60 + minutes) * 60 * 1000 + 8 * 60 * 60 * 1000;
  return new Date(NOW + offset).toISOString().slice(0, 19).replace("T", " ");
}

function entry(overrides: Partial<BackpackEntry>): BackpackEntry {
  return {
    id: "1",
    propId: "10",
    propName: "黑钻头像框",
    propType: "AVATAR_FRAME",
    channelName: "会员限定",
    coverUrl: "https://cdn.example.com/cover.png",
    validType: "FOREVER",
    validStartTime: "2026-11-01 00:00:00",
    validEndTime: null,
    wearStatus: 0,
    ...overrides,
  };
}

function item(overrides: Partial<BackpackEntry>): BackpackItem {
  return toBackpackItem(entry({ id: "1", ...overrides }));
}

describe("getBackpackValidityText", () => {
  it("永久 / 随会员等级 不计算时间", () => {
    expect(getBackpackValidityText({ validType: "FOREVER", validEndTime: null }, NOW)).toBe("永久");
    expect(
      getBackpackValidityText({ validType: "FOLLOW_GRADE", validEndTime: null }, NOW),
    ).toBe("随会员等级生效");
  });

  it("剩余时长按小时向上取整，再拆成天", () => {
    const base = { validType: "SEVEN_DAY" as const };
    // 整 14 天 23 小时：不进位，按天数展示
    expect(getBackpackValidityText({ ...base, validEndTime: endsIn(14, 23) }, NOW)).toBe(
      "剩余 14 天",
    );
    // 14 天 23 小时 30 分 → 进位成 360 小时 = 15 天
    expect(
      getBackpackValidityText({ ...base, validEndTime: endsIn(14, 23, 30) }, NOW),
    ).toBe("剩余 15 天");
    // 恰好 15 天
    expect(getBackpackValidityText({ ...base, validEndTime: endsIn(15, 0) }, NOW)).toBe(
      "剩余 15 天",
    );
    // 15 天零 1 分钟，小时数不展示
    expect(getBackpackValidityText({ ...base, validEndTime: endsIn(15, 0, 1) }, NOW)).toBe(
      "剩余 15 天",
    );
  });

  it("不足一天按小时展示，已过期为已到期", () => {
    const base = { validType: "FIXED_DAYS" as const };
    expect(getBackpackValidityText({ ...base, validEndTime: endsIn(0, 5) }, NOW)).toBe(
      "剩余 5 小时",
    );
    expect(getBackpackValidityText({ ...base, validEndTime: endsIn(0, 0) }, NOW)).toBe("已到期");
  });

  it("服务端时间按北京时间解析，不受设备时区影响", () => {
    // 距北京时间 23:59 只差 1 分钟 → 进位为 1 小时
    const elevenFiftyNine = Date.UTC(2026, 10, 30, 15, 59, 0);
    expect(
      getBackpackValidityText(
        { validType: "SEVEN_DAY", validEndTime: "2026-12-01 00:00:00" },
        elevenFiftyNine,
      ),
    ).toBe("剩余 1 小时");
  });

  it("固定期限却没有结束时间时回退为限时道具", () => {
    expect(getBackpackValidityText({ validType: "SEVEN_DAY", validEndTime: null }, NOW)).toBe(
      "限时道具",
    );
    expect(getBackpackValidityText({ validType: "SEVEN_DAY", validEndTime: "" }, NOW)).toBe(
      "限时道具",
    );
  });
});

it("背包聊天气泡保留服务端配置的文字颜色", () => {
  expect(toBackpackItem(entry({ propType: "CHAT_BUBBLE", fontColor: "#12AB34" })).fontColor).toBe("#12AB34");
});

describe("getBackpackValidityPeriod / formatBackpackDate", () => {
  it("按北京时间输出 YYYY/MM/DD 区间", () => {
    expect(formatBackpackDate("2026-11-12 23:59:59")).toBe("2026/11/12");
    expect(
      getBackpackValidityPeriod({
        validType: "SEVEN_DAY",
        validStartTime: "2026-11-12 10:30:00",
        validEndTime: "2026-11-16 10:30:00",
      }),
    ).toBe("有效期 2026/11/12-2026/11/16");
  });

  it("永久 / 随会员等级 / 缺失时间各自兜底", () => {
    expect(getBackpackValidityPeriod({ validType: "FOREVER", validStartTime: null, validEndTime: null })).toBe(
      "永久有效",
    );
    expect(
      getBackpackValidityPeriod({ validType: "FOLLOW_GRADE", validStartTime: null, validEndTime: null }),
    ).toBe("随会员等级生效");
    expect(
      getBackpackValidityPeriod({ validType: "SEVEN_DAY", validStartTime: null, validEndTime: "2026-12-13 12:00:00" }),
    ).toBe("有效期 至2026/12/13");
    expect(
      getBackpackValidityPeriod({ validType: "SEVEN_DAY", validStartTime: null, validEndTime: null }),
    ).toBe("限时道具");
    expect(formatBackpackDate("not-a-date")).toBe("");
  });
});

describe("toBackpackItem", () => {
  it("映射为视图模型，佩戴状态按 wearStatus 判定", () => {
    expect(
      toBackpackItem(
        entry({ id: "7", channelName: " 活动限定 ", coverUrl: " https://a.b/c.png ", wearStatus: 1 }),
      ),
    ).toEqual({
      id: "7",
      propId: "10",
      propType: "AVATAR_FRAME",
      name: "黑钻头像框",
      coverUrl: "https://a.b/c.png",
      animationUrl: null,
      animationType: null,
      source: "活动限定",
      validType: "FOREVER",
      validStartTime: "2026-11-01 00:00:00",
      validEndTime: null,
      wearing: true,
    });
  });

  it("渠道名缺失时按来源类型兜底", () => {
    expect(toBackpackItem(entry({ channelName: null, sourceType: "BENEFIT" })).source).toBe("会员限定");
    expect(toBackpackItem(entry({ channelName: "  ", sourceType: "BATCH" })).source).toBe("活动限定");
    expect(toBackpackItem(entry({ channelName: undefined, sourceType: undefined })).source).toBe("");
  });
});

describe("applyBackpackWear", () => {
  const frameA = item({ id: "a", propType: "AVATAR_FRAME", wearStatus: 1 });
  const frameB = item({ id: "b", propType: "AVATAR_FRAME", wearStatus: 0 });
  const bubble = item({ id: "c", propType: "CHAT_BUBBLE", wearStatus: 1 });
  const list = [frameA, frameB, bubble];

  it("非徽章类型同类型互斥：佩戴 b 后 a 自动变为未佩戴，其它类型不受影响", () => {
    expect(applyBackpackWear(list, "b", true)).toEqual([
      { ...frameA, wearing: false },
      { ...frameB, wearing: true },
      bubble,
    ]);
  });

  it("卸下只影响自身", () => {
    expect(applyBackpackWear(list, "a", false)).toEqual([{ ...frameA, wearing: false }, frameB, bubble]);
  });

  it("徽章可多枚并存", () => {
    const badges = [
      item({ id: "x", propType: "BADGE", wearStatus: 1 }),
      item({ id: "y", propType: "BADGE", wearStatus: 0 }),
    ];
    expect(applyBackpackWear(badges, "y", true).map((badge) => badge.wearing)).toEqual([true, true]);
  });

  it("状态未变化或记录不存在时保持引用", () => {
    const unchanged = applyBackpackWear(list, "a", true);
    expect(unchanged[0]).toBe(frameA);
    expect(unchanged[1]).toBe(frameB);
    expect(unchanged[2]).toBe(bubble);
    expect(applyBackpackWear(list, "missing", true)).toEqual(list);
  });
});

describe("buildBadgeWearPlan", () => {
  it("只提交有变化的记录，新增按目标顺序排列", () => {
    expect(buildBadgeWearPlan(["a", "b", "c"], ["d", "b", "a"])).toEqual({
      unwear: ["c"],
      wear: ["d"],
    });
  });

  it("无变化时不产生请求", () => {
    expect(buildBadgeWearPlan(["a", "b"], ["b", "a"])).toEqual({ unwear: [], wear: [] });
  });

  it("清空佩戴只卸下", () => {
    expect(buildBadgeWearPlan(["a", "b"], [])).toEqual({ unwear: ["a", "b"], wear: [] });
  });
});

describe("moveBackpackId", () => {
  it("前后移动并保持其余顺序", () => {
    expect(moveBackpackId(["a", "b", "c", "d"], "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveBackpackId(["a", "b", "c", "d"], "d", 0)).toEqual(["d", "a", "b", "c"]);
  });

  it("越界或不存在时返回等价新数组", () => {
    const ids = ["a", "b"];
    expect(moveBackpackId(ids, "a", 5)).toEqual(ids);
    expect(moveBackpackId(ids, "a", -1)).toEqual(ids);
    expect(moveBackpackId(ids, "a", 0)).toEqual(ids);
    expect(moveBackpackId(ids, "zz", 0)).toEqual(ids);
    expect(moveBackpackId(ids, "zz", 0)).not.toBe(ids);
  });
});

describe("sortBackpackByOrder", () => {
  const a = item({ id: "a" });
  const b = item({ id: "b" });
  const c = item({ id: "c" });

  it("按顺序表排列，表外记录按原顺序排在末尾", () => {
    expect(sortBackpackByOrder([a, b, c], ["c", "a"]).map((current) => current.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("没有顺序表时保持接口顺序", () => {
    expect(sortBackpackByOrder([a, b, c], null).map((current) => current.id)).toEqual(["a", "b", "c"]);
    expect(sortBackpackByOrder([a, b, c], []).map((current) => current.id)).toEqual(["a", "b", "c"]);
  });
});

describe("道具明细", () => {
  it("徽章上限常量与服务端一致", () => {
    expect(MAX_BADGE_WEAR_COUNT).toBe(4);
    expect(BADGE_WEAR_LIMIT_MESSAGE).toBe("最多佩戴4枚徽章");
  });

  it("列表道具转为「使用中」明细", () => {
    expect(
      toBackpackRecord(
        item({
          propType: "AVATAR_FRAME",
          validType: "SEVEN_DAY",
          validStartTime: "2026-11-12 10:30:00",
          validEndTime: "2026-11-16 10:30:00",
        }),
      ),
    ).toEqual({
      id: "1",
      propType: "AVATAR_FRAME",
      name: "黑钻头像框",
      coverUrl: "https://cdn.example.com/cover.png",
      source: "会员限定",
      status: "active",
      periodText: "有效期 2026/11/12-2026/11/16",
    });
  });

  it("全部页签按状态分组，其余页签只留对应状态", () => {
    const active = { ...toBackpackRecord(item({ id: "1" })), status: "active" as const };
    const reclaimed = { ...active, id: "2", status: "reclaimed" as const };
    const expired = { ...active, id: "3", status: "expired" as const };
    const records = [reclaimed, active, expired];

    expect(filterBackpackRecords(records, "all").map((record) => record.id)).toEqual(["1", "3", "2"]);
    expect(filterBackpackRecords(records, "expired").map((record) => record.id)).toEqual(["3"]);
    expect(filterBackpackRecords(records, "reclaimed").map((record) => record.id)).toEqual(["2"]);
  });
});


describe("道具发放通知分类", () => {
  it("使用最新背包数据定位对应类型", () => {
    const items = [item({ propName: "新坐骑", propType: "MOUNT" }), item({ propName: "新徽章", propType: "BADGE" })];
    expect(resolveGrantedPropCategory(items, "新坐骑")).toBe("MOUNT");
    expect(resolveGrantedPropCategory(items, "新徽章")).toBe("BADGE");
  });

  it("未找到或同名跨分类时无法确认分类", () => {
    const items = [item({ propName: "同名", propType: "BADGE" }), item({ propName: "同名", propType: "CARD" })];
    expect(resolveGrantedPropCategory(items, "不存在")).toBeNull();
    expect(resolveGrantedPropCategory(items, "同名")).toBeNull();
  });
});
