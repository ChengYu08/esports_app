import type { EffectBlockItem, EffectBlocking } from "./api/effect-blocking.api";
import { EFFECT_BLOCK_ITEMS } from "./api/effect-blocking.api";

/** 无权益或尚未加载配置时按默认播放；总开关关闭优先于所有子项。 */
export function blockedChannelEffects(settings?: EffectBlocking): Record<EffectBlockItem, boolean> {
  return Object.fromEntries(EFFECT_BLOCK_ITEMS.map((item) => [
    item,
    Boolean(settings?.eligible && (!settings.enabled || !settings.items[item])),
  ])) as Record<EffectBlockItem, boolean>;
}
