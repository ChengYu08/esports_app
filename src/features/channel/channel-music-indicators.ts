/** PC 包房音乐播放标识的聊天室 KV key 前缀（对齐 PC 端 utils/channel-room） */
export const CHANNEL_MUSIC_KEY_PREFIX = "channel_music_";
/** 标识 TTL：PC 每 20s 心跳续期，超时视为已停止播放（对齐 PC 端 CHANNEL_MUSIC_STATUS_TTL_MS） */
export const CHANNEL_MUSIC_STATUS_TTL_MS = 60_000;

/** 单个成员的播放标识：所在麦位与到期时间 */
export type ChannelMusicState = { micId: string; expiresAt: number };

/** 对外暴露的角标索引：userId → 播放成员所在麦位 micId（与席位 micId 匹配后才出角标） */
export type ChannelMusicIndex = ReadonlyMap<string, string>;

/**
 * 解析聊天室 KV 里的包房音乐播放标识（对齐 PC 端 useChannelMusicIndicators）：
 * 仅认 channel_music_<userId> 且 roomVersion 与当前房一致、expiresAt 未过期的条目。
 * @param entries 聊天室全部 KV（Map 或普通对象）
 * @param roomVersion 当前房间实例版本，不匹配的标识（旧实例残留）忽略
 * @param receivedAt 本次拉取时刻，早于它的 expiresAt 视为已过期
 */
export function parseChannelMusicStates(entries: Iterable<[string, string]>, roomVersion: string, receivedAt: number): Map<string, ChannelMusicState> {
  const result = new Map<string, ChannelMusicState>();
  for (const [key, value] of entries) {
    if (!key.startsWith(CHANNEL_MUSIC_KEY_PREFIX) || typeof value !== "string") {
      continue;
    }
    const actor = key.slice(CHANNEL_MUSIC_KEY_PREFIX.length);
    if (!/^\d{1,19}$/.test(actor)) {
      continue;
    }
    try {
      const state = JSON.parse(value) as { micId?: unknown; roomVersion?: unknown; expiresAt?: unknown };
      if (state?.roomVersion !== roomVersion || typeof state.micId !== "string" || typeof state.expiresAt !== "number" || !Number.isFinite(state.expiresAt) || state.expiresAt <= receivedAt) {
        continue;
      }
      result.set(actor, { micId: state.micId, expiresAt: state.expiresAt });
    } catch {
      // 格式不符的聊天室属性忽略。
    }
  }
  return result;
}
