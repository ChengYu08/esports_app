export type ProfileTab = "技能" | "评价" | "盼友圈";

export const PROFILE_TABS: readonly ProfileTab[] = [
  "技能",
  "评价",
  // 本期暂不上盼友圈；下期恢复时取消下面一行注释。
  // "盼友圈",
];

/**
 * PagerView 8 会直接 clone 每个子节点，不接受条件渲染留下的 null。
 * 按启用的 tab 选取页面，确保传入 PagerView 的始终是连续的有效页面数组。
 */
export function selectProfilePagerPages<T>(
  pages: Readonly<Record<ProfileTab, T>>,
  tabs: readonly ProfileTab[] = PROFILE_TABS,
) {
  return tabs.map((tab) => pages[tab]);
}
