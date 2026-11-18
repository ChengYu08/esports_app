export const HOME_TABS = [
  { key: "home", label: "首页" },
  { key: "god", label: "大神" },
  { key: "ranking", label: "排行榜" },
  { key: "court", label: "小法庭" },
] as const;

export type HomeTab = (typeof HOME_TABS)[number]["key"];
