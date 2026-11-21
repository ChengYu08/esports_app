export type HomeTab = "home" | "ranking" | "circle";

export const HOME_TABS: readonly { key: HomeTab; label: string }[] = [
  { key: "home", label: "首页" },
  { key: "ranking", label: "排行榜" },
  // 本期暂不上盼友圈；下期恢复时取消下面一行注释。
  // { key: "circle", label: "盼友圈" },
];

export const HOME_CONTENT_TABS = [
  { key: "god", label: "游戏大神" },
  { key: "club", label: "游戏俱乐部" },
] as const;

export type HomeContentTab = (typeof HOME_CONTENT_TABS)[number]["key"];
