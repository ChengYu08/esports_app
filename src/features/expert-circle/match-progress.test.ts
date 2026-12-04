import { describe, expect, it } from "vitest";
import { getCircleMatchProgress } from "./match-progress";

const ready = {
  gameId: "1",
  club: { id: "2" },
  modeId: "3",
  levelId: "4",
  serviceId: "5",
};

describe("圈内大神匹配填写进度", () => {
  it("空表单从零开始，未完成时不能发布", () => {
    expect(getCircleMatchProgress({})).toEqual({
      completed: 0,
      total: 5,
      progress: 0,
      ready: false,
    });
  });
  it("游戏、圈子、模式依次计入实际填写进度", () => {
    expect(getCircleMatchProgress({ gameId: "1" }).completed).toBe(1);
    expect(
      getCircleMatchProgress({ gameId: "1", club: { id: "2" } }).completed,
    ).toBe(2);
    expect(
      getCircleMatchProgress({ ...ready, levelId: null, serviceId: null })
        .completed,
    ).toBe(3);
    expect(getCircleMatchProgress(ready).ready).toBe(true);
  });
  it("上级筛选清空时，旧下级数据不算作有效完成", () => {
    expect(getCircleMatchProgress({ ...ready, gameId: null }).completed).toBe(
      0,
    );
    expect(getCircleMatchProgress({ ...ready, club: null }).completed).toBe(1);
  });
  it("配置单/双大神要求后增加必填项，选择前不可开始", () => {
    expect(
      getCircleMatchProgress({ ...ready, showCompanionPreference: true }),
    ).toMatchObject({ completed: 5, total: 6, ready: false });
    expect(
      getCircleMatchProgress({
        ...ready,
        showCompanionPreference: true,
        companionPreference: 2,
      }),
    ).toMatchObject({ completed: 6, progress: 1, ready: true });
  });
});
