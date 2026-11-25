/** 按邀请合并卡片，保留列表中最新的一条及其位置。 */
export function mergeOrderInvites<T>(messages: T[], getInviteId: (message: T) => string | undefined): T[] {
  const seen = new Set<string>();
  return messages.slice().reverse().filter((message) => {
    const inviteId = getInviteId(message);
    if (!inviteId) {
      return true;
    }
    if (seen.has(inviteId)) {
      return false;
    }
    seen.add(inviteId);
    return true;
  }).reverse();
}
