import type { ClubChannelNode } from "./api/channel.api";

/** 目录分组：GROUP 节点挂上组内房间后的树（房间列表 / 移动人员弹框共用） */
export type ChannelDirectoryGroup = ClubChannelNode & { rooms: ClubChannelNode[] };

/**
 * 目录两层节点按 GROUP 分组：组按 sort、组内房间按 sort 排序、空组与无房间配置节点过滤
 * （对齐 PC 端 ChannelRoomDirectory）；excludeRoomId 用于移动弹框排除发起方所在房间
 */
export function buildChannelGroups(nodes: ClubChannelNode[], excludeRoomId?: string): ChannelDirectoryGroup[] {
  return nodes
    .filter((node) => node.nodeType === "GROUP")
    .slice()
    .sort((a, b) => a.sort - b.sort)
    .map((group) => ({
      ...group,
      rooms: nodes
        .filter((node) => {
          if (node.nodeType !== "ROOM" || node.parentId !== group.id || !node.room) {
            return false;
          }
          if (excludeRoomId && node.roomId === excludeRoomId) {
            return false;
          }
          return true;
        })
        .slice()
        .sort((a, b) => a.sort - b.sort),
    }))
    .filter((group) => group.rooms.length > 0);
}
