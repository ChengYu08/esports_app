import { describe, expect, it } from "vitest";
import { getGameTabColors } from "./game-tab-colors";

describe("游戏筛选标签主题色", () => {
  it("使用接口返回的纯色覆盖同一游戏的备用色", () => {
    const game = { id: 10, backgroundColor: "#00B970" };
    expect(getGameTabColors(game)).toEqual(getGameTabColors({ id: 11 }));
    expect(getGameTabColors(game)).not.toEqual(getGameTabColors({ id: 10 }));
  });

  it("使用后台渐变的第一个 RGB 色标", () => {
    const backgroundColor = "linear-gradient(93deg, rgba(45, 83, 63, 0.90) -18.96%, rgba(32, 95, 62, 0.85) 91.58%)";
    expect(getGameTabColors({ id: 10, backgroundColor })).toEqual(
      getGameTabColors({ id: 11, backgroundColor: "#2D533F" }),
    );
  });

  it("使用游戏素材色处理无效配置，未知游戏使用中性色", () => {
    expect(getGameTabColors({ id: 14, backgroundColor: "rgba(999, 1, 2, 1)" })).toEqual(
      getGameTabColors({ id: 14 }),
    );
    expect(getGameTabColors({ id: 14 })).not.toEqual(getGameTabColors({ id: 999 }));
  });
});
