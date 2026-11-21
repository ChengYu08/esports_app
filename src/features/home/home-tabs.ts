export const HOME_TABS = [
  { key: "home", label: "首页" },
  { key: "ranking", label: "排行榜" },
  { key: "circle", label: "盼友圈" },
] as const;

export type HomeTab = (typeof HOME_TABS)[number]["key"];

export const HOME_CONTENT_TABS = [
  { key: "god", label: "游戏大神" },
  { key: "club", label: "游戏俱乐部" },
] as const;

export type HomeContentTab = (typeof HOME_CONTENT_TABS)[number]["key"];
