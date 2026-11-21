/** 首页列表滚动状态：scrolling 驱动轮播暂停。 */
export type ClubListScrollState = {
  scrolling: boolean;
};

/** 结束拖拽/惯性后等待稳定的时间；期间再拖拽会取消定时器。 */
export const CLUB_LIST_SCROLL_SETTLE_MS = 150;

export const initialClubListScrollState: ClubListScrollState = {
  scrolling: false,
};

export function beginClubListScroll(state: ClubListScrollState): ClubListScrollState {
  if (state.scrolling) {
    return state;
  }
  return { scrolling: true };
}

export function settleClubListScroll(state: ClubListScrollState): ClubListScrollState {
  if (!state.scrolling) {
    return state;
  }
  return initialClubListScrollState;
}
