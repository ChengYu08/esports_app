export const PROFILE_TABS = ["技能", "评价", "礼物墙", "盼友圈"] as const;

export type ProfileTab = (typeof PROFILE_TABS)[number];

export function getProfileTabs({
  isMine,
  isCompanion,
}: {
  isMine: boolean;
  isCompanion: boolean;
}): ProfileTab[] {
  if (isMine && !isCompanion) {
    return PROFILE_TABS.filter((tab) => tab !== "盼友圈");
  }
  return [...PROFILE_TABS];
}

export function resolveProfileTab(
  tab: ProfileTab,
  tabs: readonly ProfileTab[],
): ProfileTab {
  if (tabs.includes(tab)) {
    return tab;
  }
  return tabs[0] ?? "技能";
}
