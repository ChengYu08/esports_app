export type GiftPoint = { x: number; y: number };

// 与 PC ChannelGiftTrajectoryLayer 的飞行、放大和七瓣礼物圈保持相同节奏。
export const GIFT_FLIGHT_MS = 800;
export const GIFT_ARRIVAL_MS = 1200;
export const GIFT_FLIGHT_LIFETIME_MS = 2400;
export const GIFT_HALO_COUNT = 7;
export const GIFT_HALO_MS = 1040;
export const GIFT_HALO_START_MS = 640;
export const GIFT_HALO_STAGGER_MS = 45;
export const GIFT_HALO_SIZE = 22;
export const GIFT_HALO_OFFSET = 34 - GIFT_HALO_SIZE / 2;
export const GIFT_FLIGHT_STEPS = [0, 0.25, 0.5, 0.75, 1];

/** 二次贝塞尔轨迹沿起终点法向、朝屏幕下方拱起。 */
export function giftFlightPoints(from: GiftPoint, to: GiftPoint): GiftPoint[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  let nx = -dy / distance;
  let ny = dx / distance;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const bulge = Math.min(120, Math.max(40, distance * 0.3));
  const control = { x: from.x + dx / 2 + nx * bulge, y: from.y + dy / 2 + ny * bulge };
  return GIFT_FLIGHT_STEPS.map((t) => {
    const u = 1 - t;
    return {
      x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
    };
  });
}

export function giftHaloDirection(index: number): GiftPoint {
  const angle = index * 2 * Math.PI / GIFT_HALO_COUNT;
  return { x: Math.sin(angle), y: -Math.cos(angle) };
}
