type Member = { userId: string; roleCode?: string };
type Action = { userId?: string | number; actionType?: number };

/** 用成员事件修正可能滞后的房间成员快照，null 表示暂时无法判断。 */
export function createReceptionPresenceTracker() {
  let members: Member[] = [];
  let hasLeave = false;
  const departed = new Set<string>();
  const absentInSnapshot = new Set<string>();
  const pending = new Set<string>();

  function presence(): boolean | null {
    if (!hasLeave || members.length === 0) {
      return null;
    }
    if (members.some((member) => !departed.has(String(member.userId)) && member.roleCode === "CLUB_SERVICE")) {
      return true;
    }
    return pending.size > 0 ? null : false;
  }

  return {
    updateMembers(next: Member[]) {
      const ids = new Set(next.map((member) => String(member.userId)));
      if (members.length > 0 && next.length > 0 && members.some((member) => !ids.has(String(member.userId)))) {
        hasLeave = true;
        // 新名单已不含离开者，不能让历史上未确认的进入事件永久阻挡兜底。
        pending.clear();
      }
      for (const id of departed) {
        if (!ids.has(id)) {
          absentInSnapshot.add(id);
        } else if (absentInSnapshot.has(id)) {
          // 漏掉重进事件时，以后续重新出现的成员快照恢复其在房状态。
          departed.delete(id);
          absentInSnapshot.delete(id);
        }
      }
      members = next;
      for (const member of next) {
        pending.delete(String(member.userId));
      }
      return presence();
    },
    applyActions(actions: Action[]) {
      for (const action of actions) {
        const id = action.userId == null ? "" : String(action.userId);
        if (!id) {
          continue;
        }
        if (action.actionType === 2) {
          departed.add(id);
          absentInSnapshot.delete(id);
          pending.clear();
          hasLeave = true;
        } else if (action.actionType === 1) {
          departed.delete(id);
          absentInSnapshot.delete(id);
          if (!members.some((member) => String(member.userId) === id)) {
            pending.add(id);
          }
        }
      }
      return presence();
    },
  };
}
