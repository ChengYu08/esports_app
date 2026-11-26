import { describe, expect, it } from "vitest";
import { buildChannelGroups } from "./channel-directory";
import type { ClubChannelNode } from "./api/channel.api";

const node = (patch: Partial<ClubChannelNode>): ClubChannelNode => ({
  id: "n",
  nodeType: "GROUP",
  nodeName: "",
  sort: 0,
  ...patch,
});

const nodes: ClubChannelNode[] = [
  node({ id: "g2", nodeType: "GROUP", nodeName: "售后大厅", sort: 2 }),
  node({ id: "r2", nodeType: "ROOM", parentId: "g1", roomId: "12", nodeName: "房间B", sort: 2 }),
  node({ id: "g1", nodeType: "GROUP", nodeName: "接待大厅", sort: 1 }),
  node({ id: "r3", nodeType: "ROOM", parentId: "g2", roomId: "13", nodeName: "无配置房" }),
  node({ id: "r1", nodeType: "ROOM", parentId: "g1", roomId: "11", nodeName: "房间A", sort: 1, room: { id: "11", roomVersion: "1" } }),
  node({ id: "r2b", nodeType: "ROOM", parentId: "g1", roomId: "12", nodeName: "房间B", sort: 2, room: { id: "12", roomVersion: "1" } }),
];

describe("频道目录分组", () => {
  it("按组序/房序排序并过滤空组与无配置房间", () => {
    const groups = buildChannelGroups(nodes);
    expect(groups.map((group) => group.nodeName)).toEqual(["接待大厅"]);
    expect(groups[0].rooms.map((room) => room.roomId)).toEqual(["11", "12"]);
  });
  it("排除指定房间（移动弹框排除本房）", () => {
    const groups = buildChannelGroups(nodes, "11");
    expect(groups[0].rooms.map((room) => room.roomId)).toEqual(["12"]);
  });
});
