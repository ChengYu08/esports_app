import type { Tracker } from "./types";

/** 未接入的平台不读取设备信息，也不引用 Android 实现和配置。 */
export const tracker: Tracker = {
  init() {},
  destroy() {},
  visitPage() {},
  track() {},
};
