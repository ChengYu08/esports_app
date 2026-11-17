import { apiClient } from "@/core/network/api-client";

/** panzhi /client/v1 包络：code === "SUCCESS" 且 data 可为 null（频道关闭时目录为 null） */
type ApiEnvelope<T> = { code?: string; info?: string; data?: T | null };

/** 频道节点类型：GROUP 分组 / ROOM 房间（两层目录） */
export type ClubChannelNodeType = "GROUP" | "ROOM";

export interface ClubChannelNode {
  id: string;
  parentId?: string | null;
  roomId?: string | null;
  nodeType: ClubChannelNodeType;
  nodeName: string;
  sort: number;
}

/** 俱乐部频道目录（对齐 PC 端 ClubChannel / 后端 ChannelVO，字段本身为驼峰、ID 为字符串） */
export interface ClubChannel {
  id: string;
  clubId: string;
  channelName: string;
  enabled: boolean;
  /** 单个房间可设置的人数上下限 */
  roomCapacityMin?: number | null;
  roomCapacityMax?: number | null;
  /** 可设置的麦位上下限与新建房间默认麦位数 */
  micCountMin?: number | null;
  micCountMax?: number | null;
  micCountDefault?: number | null;
  /** 新入队人数上限 */
  micQueueLimit?: number | null;
  /** 已按 sort、id 排序的两层节点；房间当前配置（node.room）本阶段不消费，暂不展开 */
  nodes: ClubChannelNode[];
}

type ApiChannelNode = {
  id: string | number;
  parentId?: string | number | null;
  roomId?: string | number | null;
  nodeType: string;
  nodeName?: string | null;
  sort?: number | null;
};

type ApiClubChannel = {
  id: string | number;
  clubId: string | number;
  channelName?: string | null;
  enabled?: boolean | null;
  roomCapacityMin?: number | null;
  roomCapacityMax?: number | null;
  micCountMin?: number | null;
  micCountMax?: number | null;
  micCountDefault?: number | null;
  micQueueLimit?: number | null;
  nodes?: ApiChannelNode[] | null;
};

function mapChannelNode(node: ApiChannelNode): ClubChannelNode {
  return {
    id: String(node.id),
    parentId: node.parentId != null ? String(node.parentId) : null,
    roomId: node.roomId != null ? String(node.roomId) : null,
    nodeType: node.nodeType === "ROOM" ? "ROOM" : "GROUP",
    nodeName: node.nodeName ?? "",
    sort: node.sort ?? 0,
  };
}

/**
 * 查询俱乐部频道公开目录（对齐 PC 端 useClubChannel.directory，公开接口不鉴权）。
 * 频道未开启/未配置时后端返回 data 为 null——「是否开启频道」即本函数返回非 null。
 */
export async function fetchClubChannelDirectory(
  clubId: string,
  signal?: AbortSignal,
): Promise<ClubChannel | null> {
  const response = await apiClient<ApiEnvelope<ApiClubChannel | null>>(
    `/client/v1/channel/public/directory?clubId=${encodeURIComponent(clubId)}`,
    { method: "GET", signal },
  );
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "频道信息加载失败");
  }
  const data = response.data;
  if (!data) {
    return null;
  }
  return {
    id: String(data.id),
    clubId: String(data.clubId),
    channelName: data.channelName ?? "",
    enabled: data.enabled ?? false,
    roomCapacityMin: data.roomCapacityMin ?? null,
    roomCapacityMax: data.roomCapacityMax ?? null,
    micCountMin: data.micCountMin ?? null,
    micCountMax: data.micCountMax ?? null,
    micCountDefault: data.micCountDefault ?? null,
    micQueueLimit: data.micQueueLimit ?? null,
    nodes: (data.nodes ?? []).map(mapChannelNode),
  };
}
