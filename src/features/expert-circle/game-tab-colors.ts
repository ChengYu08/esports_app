import type { Game } from "@/features/home/api/home.types";

// 后台未配置主题色时，从目录中的游戏图标和背景图取参考色。
const GAME_ART_COLORS: Partial<Record<number, readonly number[]>> = {
  10: [45, 83, 63],
  11: [0, 185, 112],
  12: [36, 118, 150],
  13: [82, 103, 122],
  14: [151, 114, 60],
  15: [182, 108, 38],
  16: [73, 120, 128],
  17: [174, 75, 65],
};

function colorChannels(color: string) {
  if (/^#[\da-f]{6}$/i.test(color)) {
    return [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));
  }

  // 目录也会用 CSS 渐变配置主题，用第一个 RGB 色标给标签着色。
  const rgb = color.match(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*[,)]/i);
  const channels = rgb?.slice(1).map(Number);
  return channels?.every((channel) => channel <= 255) ? channels : undefined;
}

function blend(channels: readonly number[], base: number, weight: number) {
  return `rgb(${channels.map((channel) => Math.round(base + (channel - base) * weight)).join(", ")})`;
}

export function getGameTabColors(game: Pick<Game, "id" | "backgroundColor">) {
  const channels = colorChannels(game.backgroundColor?.trim() ?? "")
    ?? GAME_ART_COLORS[game.id]
    ?? [101, 111, 128];

  return {
    background: blend(channels, 255, 0.1),
    border: blend(channels, 255, 0.2),
    selectedBackground: blend(channels, 255, 0.21),
    selectedBorder: blend(channels, 255, 0.62),
    selectedText: blend(channels, 24, 0.62),
  };
}
