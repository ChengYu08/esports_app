import { describe, expect, it } from "vitest";
import { CHANNEL_MUSIC_KEY_PREFIX, parseChannelMusicStates } from "./channel-music-indicators";

describe("包房音乐播放标识解析", () => {
  const now = 1_000_000;

  it("解析当前实例未过期的播放标识", () => {
    const states = parseChannelMusicStates(
      [
        [`${CHANNEL_MUSIC_KEY_PREFIX}123`, JSON.stringify({ micId: "mic-1", roomVersion: "2", expiresAt: now + 60_000 })],
      ],
      "2",
      now,
    );
    expect(states.get("123")).toEqual({ micId: "mic-1", expiresAt: now + 60_000 });
  });

  it("忽略其他房间的 KV 与非法 userId", () => {
    const states = parseChannelMusicStates(
      [
        ["mic_revision", "9"],
        [`${CHANNEL_MUSIC_KEY_PREFIX}abc`, JSON.stringify({ micId: "mic-1", roomVersion: "2", expiresAt: now + 60_000 })],
        [`${CHANNEL_MUSIC_KEY_PREFIX}12345678901234567890`, JSON.stringify({ micId: "mic-1", roomVersion: "2", expiresAt: now + 60_000 })],
        [`${CHANNEL_MUSIC_KEY_PREFIX}456`, "不是 JSON"],
      ],
      "2",
      now,
    );
    expect(states.size).toBe(0);
  });

  it("忽略实例不匹配与已过期的标识", () => {
    const states = parseChannelMusicStates(
      [
        [`${CHANNEL_MUSIC_KEY_PREFIX}1`, JSON.stringify({ micId: "mic-1", roomVersion: "1", expiresAt: now + 60_000 })],
        [`${CHANNEL_MUSIC_KEY_PREFIX}2`, JSON.stringify({ micId: "mic-1", roomVersion: "2", expiresAt: now })],
        [`${CHANNEL_MUSIC_KEY_PREFIX}3`, JSON.stringify({ micId: "mic-1", roomVersion: "2", expiresAt: now - 1 })],
      ],
      "2",
      now,
    );
    expect(states.size).toBe(0);
  });

  it("忽略 micId 缺失或类型不符的标识", () => {
    const states = parseChannelMusicStates(
      [
        [`${CHANNEL_MUSIC_KEY_PREFIX}4`, JSON.stringify({ roomVersion: "2", expiresAt: now + 60_000 })],
        [`${CHANNEL_MUSIC_KEY_PREFIX}5`, JSON.stringify({ micId: 9, roomVersion: "2", expiresAt: now + 60_000 })],
        [`${CHANNEL_MUSIC_KEY_PREFIX}6`, JSON.stringify({ micId: "mic-1", roomVersion: "2", expiresAt: "soon" })],
      ],
      "2",
      now,
    );
    expect(states.size).toBe(0);
  });
});
