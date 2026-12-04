import { describe, expect, it } from "vitest";
import type { GodListItem } from "@/features/god/api/god.api";
import { getExpertKey, mergeExpertPages } from "./expert-list";

function expert(userId: number, clubId = 1): GodListItem {
  return {
    userId,
    clubId,
    nickname: `大神${userId}`,
    avatar: "",
    sex: 0,
    age: null,
    signature: "",
    gameName: "",
    tagName: "",
    tagColor: "",
    modeName: "",
    levelName: "",
    serviceName: "",
    onlineStatus: 0,
    gameStatus: 0,
    price: 1,
    orderCount: 0,
    voiceUrl: null,
    voiceDurationSeconds: null,
  };
}

describe("首页大神分页合并", () => {
  it("数据未加载或分页为空时返回空列表", () => {
    expect(mergeExpertPages(undefined)).toEqual([]);
    expect(mergeExpertPages([])).toEqual([]);
    expect(mergeExpertPages([{ items: [] }])).toEqual([]);
  });

  it("去除同页内的重复大神，保留接口顺序", () => {
    const first = expert(1);
    const second = expert(2);
    expect(
      mergeExpertPages([{ items: [first, second, { ...first }] }]),
    ).toEqual([first, second]);
  });

  it("相邻分页重复返回截图中的一整行时，仍生成唯一的双列行标识", () => {
    const first = expert(50100054, 1000005);
    const second = expert(50200023, 1000118);
    const third = expert(50200056);
    const fourth = expert(50100115);
    const result = mergeExpertPages([
      { items: [first, second] },
      { items: [{ ...first }, { ...second }, third, fourth] },
    ]);
    expect(result).toEqual([first, second, third, fourth]);
    const keys = result.map(getExpertKey);
    expect(new Set(keys).size).toBe(result.length);
    const rowKeys = [keys.slice(0, 2).join(":"), keys.slice(2, 4).join(":")];
    expect(new Set(rowKeys).size).toBe(rowKeys.length);
  });

  it("同一用户在不同圈子的入口都保留，标识与详情跳转身份一致", () => {
    const firstClub = expert(1, 10);
    const secondClub = expert(1, 20);
    const result = mergeExpertPages([{ items: [firstClub, secondClub] }]);
    expect(result).toEqual([firstClub, secondClub]);
    expect(result.map(getExpertKey)).toEqual(["10:1", "20:1"]);
  });

  it("重复页不改变已有卡片的位置和对象，也不修改查询缓存的原始条数", () => {
    const first = expert(1);
    const second = expert(2);
    const pages = [
      { items: [first, second], total: 5 },
      { items: [{ ...first, price: 99 }, { ...second }], total: 5 },
    ];
    const before = JSON.stringify(pages);
    const result = mergeExpertPages(pages);
    expect(result).toEqual([first, second]);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(JSON.stringify(pages)).toBe(before);
    expect(pages.reduce((count, page) => count + page.items.length, 0)).toBe(4);
  });

  it("重新刷新后使用新数据，不保留上次分页的去重状态", () => {
    const oldItem = expert(1);
    mergeExpertPages([{ items: [oldItem, expert(2)] }]);
    const refreshedItem = { ...oldItem, price: 10 };
    expect(mergeExpertPages([{ items: [refreshedItem] }])).toEqual([
      refreshedItem,
    ]);
  });
});
