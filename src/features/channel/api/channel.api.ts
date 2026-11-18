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
  room?: ChannelRoom | null;
}

export interface ChannelRoom {
  id: string | number;
  roomVersion: string | number;
  roomName?: string;
  roomType?: string;
  creatorUserId?: string | number;
  channelId?: string | number;
  clubId?: string | number;
  rongChatroomId?: string;
  rtcChannelName?: string;
  micMode?: "FREE" | "QUEUE";
  micCount?: number;
  backgroundUrl?: string;
  accessType?: string;
  notice?: string;
}

export interface ChannelOrderInvite {
  inviteId: string | number;
  inviteNo?: string;
  creatorUserId: string | number;
  creatorNickname?: string;
  buyerUserId: string | number;
  buyerNickname?: string;
  inviteStatus?: string;
  totalAmount?: string | number;
}

export interface ChannelMicState {
  roomId: string;
  roomVersion: string | number;
  stateVersion: number;
  micCount: number;
  micMode: "FREE" | "QUEUE";
  queueLimit: number;
  seats: { seatNo: number; userId: string; micId: string; muted: boolean }[];
  queue: { userId: string; entryId: string; state: string; offerSeatNo?: number; offerId?: string }[];
}

/** 当前用户在频道房的操作权限（后端实时查 club_position，进房时取即为最新，对齐 PC 端 ChannelRoomPermissions） */
export interface ChannelRoomPermissions {
  /** 房间管理：踢出成员、强制下麦、麦位审批（会长/语聊接待） */
  canManageRoom: boolean;
  /** 移动成员到其他房间（会长/语聊接待/管理） */
  canMoveMembers: boolean;
  /** 麦位申请审批 */
  canApproveMic: boolean;
  /** 派单（仅语聊接待） */
  canDispatchOrder: boolean;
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
  /** 已按 sort、id 排序的两层节点及房间配置 */
  nodes: ClubChannelNode[];
}

type ApiChannelNode = {
  id: string | number;
  parentId?: string | number | null;
  roomId?: string | number | null;
  nodeType: string;
  nodeName?: string | null;
  sort?: number | null;
  room?: ChannelRoom | null;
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
    room: node.room ?? null,
  };
}

/** 按分类及房间顺序获取默认入房候选。 */
export function getChannelRoomCandidates(channel: ClubChannel): ChannelRoom[] {
  const nodes = channel.nodes;
  return nodes
    .filter((node) => node.nodeType === "GROUP")
    .slice()
    .sort((a, b) => a.sort - b.sort)
    .flatMap((group) => nodes
      .filter((node) => node.nodeType === "ROOM" && node.parentId === group.id && node.room)
      .slice()
      .sort((a, b) => a.sort - b.sort)
      .map((node) => node.room as ChannelRoom));
}

async function channelPost<T>(path: string, token: string, action: object): Promise<T> {
  const response = await apiClient<ApiEnvelope<T>>(path, {
    method: "POST",
    token,
    body: { action },
  });
  if (response.code !== "SUCCESS" || response.data == null) {
    throw new Error(response.info || "频道请求失败，请稍后重试");
  }
  return response.data;
}

export const channelRoomApi = {
  async orderInvite(inviteId: string, token: string) {
    const response = await apiClient<ApiEnvelope<ChannelOrderInvite>>(`/client/v1/room-order/invites/${encodeURIComponent(inviteId)}`, { method: "GET", token });
    if (response.code !== "SUCCESS" || !response.data) {
      throw new Error(response.info || "发单通知加载失败");
    }
    return response.data;
  },
  async stats(clubId: string) {
    const response = await apiClient<ApiEnvelope<{ rooms: { roomId: string; roomVersion: string | number | null; onlineCount: number | null }[] }>>(`/client/v1/channel/stats?clubId=${encodeURIComponent(clubId)}`, { method: "GET" });
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "房间人数加载失败");
    }
    return response.data;
  },
  async orderInvites(roomId: string, token: string) {
    const response = await apiClient<ApiEnvelope<ChannelOrderInvite[]>>(`/client/v1/room-order/rooms/${encodeURIComponent(roomId)}/invites?limit=50`, { method: "GET", token });
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "发单通知加载失败");
    }
    return response.data ?? [];
  },
  preflight(roomId: string, requestId: string, token: string, password?: string) {
    return channelPost<ChannelRoom>("/client/v1/channel/rooms/preflight", token, { roomId, requestId, password });
  },
  join(roomId: string, requestId: string, token: string, password?: string) {
    return channelPost<ChannelRoom>("/client/v1/channel/rooms/join", token, { roomId, requestId, password });
  },
  micState(roomId: string, token: string) {
    return channelPost<ChannelMicState>("/client/v1/channelRoom/mic/state", token, { roomId });
  },
  members(roomId: string, token: string) {
    // 对齐 PC 端 ChannelMember：sex 用于性别图标，birth（yyyy-MM-dd）由前端按当前日期算年龄展示
    return channelPost<{ userId: string; nickname?: string; headImage?: string; sex?: number | null; birth?: string | null }[]>("/client/v1/channel/rooms/members", token, { roomId });
  },
  /** 当前用户在目标频道房的操作权限（对齐 PC 端 useClubChannel.permissions，实时查岗位表） */
  permissions(roomId: string, token: string) {
    return channelPost<ChannelRoomPermissions>("/client/v1/channel/rooms/permissions", token, { roomId });
  },
  operateMic(roomId: string, roomVersion: string | number, token: string, action: { type: string; seatNo?: number; micId?: string; entryId?: string; offerId?: string; userId?: string }) {
    return channelPost<ChannelMicState>("/client/v1/channelRoom/mic", token, { ...action, roomId, roomVersion });
  },
  /** 管理员踢出房间成员（对齐 PC 端 useChannelRoom.kickOut）；成功时后端可能不返回 data */
  async kickOut(roomId: string, roomVersion: string | number, token: string, userId: string) {
    const response = await apiClient<ApiEnvelope<unknown>>(
      `/client/v1/channelRoom/${encodeURIComponent(roomId)}/kickOut`,
      { method: "POST", token, body: { action: { roomVersion, userId } } },
    );
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "踢出失败，请稍后重试");
    }
  },
};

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
