export const HOME_TABS = [
  { key: "home", label: "首页" },
  { key: "god", label: "大神" },
  { key: "ranking", label: "排行榜" },
  { key: "circle", label: "盼友圈" },
] as const;

export type HomeTab = (typeof HOME_TABS)[number]["key"];
