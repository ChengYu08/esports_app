type MemberAction = { userId?: string; actionType?: number };

/** 展示接口缓存 5 秒；这段时间内及请求期间的实时事件优先于快照。 */
export function createMemberSnapshotEvents() {
  const latest = new Map<string, { actionType: number; at: number }>();
  return {
    record(actions: MemberAction[], now = Date.now()) {
      for (const { userId, actionType } of actions) {
        if (userId && (actionType === 1 || actionType === 2)) {
          latest.set(String(userId), { actionType, at: now });
        }
      }
    },
    apply(ids: string[], requestStartedAt: number) {
      const members = new Set(ids);
      for (const [id, event] of latest) {
        if (event.at < requestStartedAt - 5_000) {
          latest.delete(id);
        } else if (event.actionType === 2) {
          members.delete(id);
        } else {
          members.add(id);
        }
      }
      return [...members];
    },
  };
}
