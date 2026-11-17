/** 单个游戏的成员筛选状态（性别/状态/排序/模式/等级/标签） */
export type ClubGameFilters = {
  priceSort: "DEFAULT" | "ASC" | "DESC";
  sex?: 1 | 2;
  gameStatus?: 0 | 1;
  gameModeId?: number;
  gameLevelId?: number;
  tagId?: number;
};

/** 新游戏的初始筛选：全部不限、默认排序 */
export function createClubGameFilters(): ClubGameFilters {
  return { priceSort: "DEFAULT" };
}

/** 是否存在生效中的筛选项（筛选按钮据此显示红色/深色） */
export function hasActiveClubGameFilters(filters: ClubGameFilters): boolean {
  return (
    filters.priceSort !== "DEFAULT" ||
    filters.sex !== undefined ||
    filters.gameStatus !== undefined ||
    filters.gameModeId !== undefined ||
    filters.gameLevelId !== undefined ||
    filters.tagId !== undefined
  );
}

/** 重置为初始筛选（聚合筛选面板「重置」按钮） */
export function resetClubGameFilters(): ClubGameFilters {
  return createClubGameFilters();
}
