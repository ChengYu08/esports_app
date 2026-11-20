import type { ChannelMicState } from "./api/channel.api";

/** 只接收当前房间实例的最新麦位快照。 */
export function acceptChannelMicState(
  current: ChannelMicState | null,
  next: ChannelMicState,
  roomId: string,
  roomVersion: string | number,
): ChannelMicState | null {
  if (String(next.roomId) !== roomId || String(next.roomVersion) !== String(roomVersion)) {
    return current;
  }
  if (current && String(current.roomId) === roomId && String(current.roomVersion) === String(roomVersion) && current.stateVersion > next.stateVersion) {
    return current;
  }
  return next;
}
