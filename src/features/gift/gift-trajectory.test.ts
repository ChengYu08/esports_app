import { describe, expect, it } from "vitest";

import { GIFT_HALO_COUNT, giftFlightPoints, giftHaloDirection } from "./gift-trajectory";

describe("与 PC 一致的礼物轨迹", () => {
  it("向左右赠送都朝屏幕下方拱起，四分点与 PC 贝塞尔采样一致", () => {
    const from = { x: 0, y: 0 };
    const to = { x: 200, y: 0 };
    expect(giftFlightPoints(from, to)).toEqual([
      from, { x: 50, y: 22.5 }, { x: 100, y: 30 }, { x: 150, y: 22.5 }, to,
    ]);
    expect(giftFlightPoints(to, from)).toEqual([...giftFlightPoints(from, to)].reverse());
  });

  it("从面板向头像飞行的垂直轨迹保留弧度，同点或长距离不会产生无效坐标", () => {
    const points = giftFlightPoints({ x: 200, y: 500 }, { x: 200, y: 100 });
    expect(points[2]).toEqual({ x: 260, y: 300 });
    expect(giftFlightPoints({ x: 20, y: 30 }, { x: 20, y: 30 })).toEqual(Array(5).fill({ x: 20, y: 30 }));
    expect(giftFlightPoints({ x: 0, y: 0 }, { x: 1000, y: 0 })[2]).toEqual({ x: 500, y: 60 });
  });

  it("七个小礼物均匀分布在头像周围，首个在头像正上方", () => {
    const directions = Array.from({ length: GIFT_HALO_COUNT }, (_, index) => giftHaloDirection(index));
    expect(directions).toHaveLength(7);
    expect(directions[0]).toEqual({ x: 0, y: -1 });
    for (const direction of directions) {
      expect(Math.hypot(direction.x, direction.y)).toBeCloseTo(1);
    }
    expect(directions.reduce((sum, { x }) => sum + x, 0)).toBeCloseTo(0);
    expect(directions.reduce((sum, { y }) => sum + y, 0)).toBeCloseTo(0);
  });
});
