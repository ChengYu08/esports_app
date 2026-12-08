export type CircleVideoTransition = {
  opacity: number;
};

/** 根据视频相对视口的位置计算轻量淡入淡出，不改变视频的位置和尺寸。 */
export function getCircleVideoTransition(progress: number): CircleVideoTransition {
  "worklet";
  const clampedProgress = Math.max(-1, Math.min(1, progress));
  const distance = Math.abs(clampedProgress);

  return {
    opacity: 1 - distance * 0.06,
  };
}
