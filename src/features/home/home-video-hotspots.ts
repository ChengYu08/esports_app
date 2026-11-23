export const HOME_VIDEO_SIZE = {
  width: 720,
  height: 1280,
} as const;

export type HomeVideoHotspotAction =
  | "gameClub"
  | "panzhiClub"
  | "gameGod"
  | "ranking"
  | "quickMatch";

type SourceFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type HomeVideoHotspot = {
  id: string;
  accessibilityLabel: string;
  action: HomeVideoHotspotAction;
  frame: SourceFrame;
};

export type HotspotViewport = {
  width: number;
  height: number;
};

export const HOME_VIDEO_HOTSPOTS: readonly HomeVideoHotspot[] = [
  {
    id: "game-club",
    accessibilityLabel: "进入游戏俱乐部",
    action: "gameClub",
    frame: { x: 275, y: 15, width: 370, height: 220 },
  },
  {
    id: "panzhi-club",
    accessibilityLabel: "进入盼之俱乐部主页",
    action: "panzhiClub",
    frame: { x: 55, y: 230, width: 290, height: 215 },
  },
  {
    id: "game-god",
    accessibilityLabel: "进入游戏大神",
    action: "gameGod",
    frame: { x: 365, y: 510, width: 325, height: 210 },
  },
  {
    id: "ranking",
    accessibilityLabel: "进入巅峰榜",
    action: "ranking",
    frame: { x: 30, y: 865, width: 335, height: 185 },
  },
  {
    id: "quick-match-top",
    accessibilityLabel: "进入快速匹配",
    action: "quickMatch",
    frame: { x: 360, y: 245, width: 155, height: 175 },
  },
  {
    id: "quick-match-middle-top",
    accessibilityLabel: "进入快速匹配",
    action: "quickMatch",
    frame: { x: 165, y: 500, width: 155, height: 195 },
  },
  {
    id: "quick-match-middle-bottom",
    accessibilityLabel: "进入快速匹配",
    action: "quickMatch",
    frame: { x: 430, y: 730, width: 155, height: 190 },
  },
  {
    id: "quick-match-bottom",
    accessibilityLabel: "进入快速匹配",
    action: "quickMatch",
    frame: { x: 235, y: 1045, width: 175, height: 205 },
  },
];

export function projectHotspotToViewport(
  frame: SourceFrame,
  viewport: HotspotViewport,
) {
  if (viewport.width <= 0 || viewport.height <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }

  const scale = Math.max(
    viewport.width / HOME_VIDEO_SIZE.width,
    viewport.height / HOME_VIDEO_SIZE.height,
  );
  const offsetX = (viewport.width - HOME_VIDEO_SIZE.width * scale) / 2;
  const offsetY = (viewport.height - HOME_VIDEO_SIZE.height * scale) / 2;
  const left = offsetX + frame.x * scale;
  const top = offsetY + frame.y * scale;
  const right = left + frame.width * scale;
  const bottom = top + frame.height * scale;
  const visibleLeft = Math.max(0, left);
  const visibleTop = Math.max(0, top);
  const visibleRight = Math.min(viewport.width, right);
  const visibleBottom = Math.min(viewport.height, bottom);

  return {
    left: visibleLeft,
    top: visibleTop,
    width: Math.max(0, visibleRight - visibleLeft),
    height: Math.max(0, visibleBottom - visibleTop),
  };
}
