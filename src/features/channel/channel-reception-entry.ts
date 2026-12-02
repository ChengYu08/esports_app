/** 仅由接待通知点击设置，避免普通邀请链接触发免确认切房。 */
let pending: { roomId: string; clubId: string; userId: string; expiresAt: number } | null = null;

export function markChannelReceptionEntry(roomId: string, clubId: string, userId: string, expiresAt: number) {
  pending = { roomId, clubId, userId, expiresAt };
}

export function isChannelReceptionEntry(roomId: string, clubId: string, userId: string) {
  return Boolean(pending && pending.roomId === roomId && pending.clubId === clubId && pending.userId === userId && pending.expiresAt > Date.now());
}

export function clearChannelReceptionEntry(roomId: string, clubId: string, userId: string) {
  if (pending?.roomId === roomId && pending.clubId === clubId && pending.userId === userId) {
    pending = null;
  }
}
