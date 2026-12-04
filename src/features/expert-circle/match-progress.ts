export type CircleMatchFields = {
  gameId?: string | null;
  club?: { id: string } | null;
  modeId?: string | null;
  levelId?: string | null;
  serviceId?: string | null;
  showCompanionPreference?: boolean;
  companionPreference?: number | null;
};

/** 只表示实际已填写的必填项，不把时间动画当作匹配成功率。 */
export function getCircleMatchProgress(fields: CircleMatchFields) {
  const steps = [
    Boolean(fields.gameId),
    Boolean(fields.gameId && fields.club?.id),
    Boolean(fields.gameId && fields.club?.id && fields.modeId),
    Boolean(
      fields.gameId && fields.club?.id && fields.modeId && fields.levelId,
    ),
    Boolean(
      fields.gameId &&
      fields.club?.id &&
      fields.modeId &&
      fields.levelId &&
      fields.serviceId,
    ),
  ];
  if (fields.showCompanionPreference) {
    steps.push(steps.every(Boolean) && Boolean(fields.companionPreference));
  }
  const completed = steps.filter(Boolean).length;
  return {
    completed,
    total: steps.length,
    progress: completed / steps.length,
    ready: completed === steps.length,
  };
}
