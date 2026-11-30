import { channelRoomApi, fetchClubChannelDirectory, getChannelRoomCandidates, type ChannelRoom } from "@/features/channel/api/channel.api";

export type NoGrabLobbyRooms = {
  clubId: string;
  channelId: string;
  channelName: string;
  rooms: { room: ChannelRoom; count: number }[];
};

/** 显示引导前加载房间，仅展示有人的公开房，空列表不创建弹窗。 */
export async function loadNoGrabLobbyRooms(clubId: string): Promise<NoGrabLobbyRooms | null> {
  const [directory, stats] = await Promise.all([fetchClubChannelDirectory(clubId), channelRoomApi.stats(clubId)]);
  if (!directory || !directory.enabled) {
    return null;
  }
  const counts = new Map((stats?.rooms ?? []).map(room => [String(room.roomId), room.onlineCount ?? 0]));
  const rooms = getChannelRoomCandidates(directory)
    .filter(room => room.accessType !== "PASSWORD")
    .map(room => ({ room, count: counts.get(String(room.id)) ?? 0 }))
    .filter(item => item.count > 0);
  return { clubId, channelId: directory.id, channelName: directory.channelName, rooms };
}
