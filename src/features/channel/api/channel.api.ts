import { apiClient } from "@/core/network/api-client";
import type { AvatarFrame } from "@/types/avatar";
import type { UserBadge } from "@/types/user-badge";

export type ChannelMemberAppearance = {
  avatarFrame?: AvatarFrame | null;
  chatBubble?: AvatarFrame | null;
  entryEffect?: AvatarFrame | null;
  mount?: AvatarFrame | null;
  badges?: UserBadge[] | null;
};

export type ChannelMemberSnapshot = {
  userId: string;
  nickname?: string;
  gradeCode?: string | null;
  gradeName?: string | null;
  headImage?: string;
  sex?: number | null;
  birth?: string | null;
  appearance?: ChannelMemberAppearance | null;
};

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
  /** 房间选择的背景主题 ID（后端 Long 序列化为字符串），空表示跟随平台默认 */
  backgroundThemeId?: string;
  /** 移动端实际生效的背景图地址（按生效主题推导，未配置时为空） */
  mobileBackgroundUrl?: string;
  coverUrl?: string | null;
  accessType?: string;
  notice?: string;
}

export interface ChannelOrderInvite {
  inviteId: string | number;
  roomId?: string | number;
  inviteNo?: string;
  creatorUserId: string | number;
  creatorNickname?: string;
  creatorAvatar?: string | null;
  buyerUserId: string | number;
  buyerNickname?: string;
  inviteStatus?: string;
  tradeStatus?: string;
  dispatchType?: string;
  matchStatus?: string;
  quickMatchRequestNo?: string | null;
  serverTime?: string;
  expireTime?: string | null;
  payDeadline?: string | null;
  actions?: string[];
  version?: number;
  items?: { itemId: string; companionUserId?: string | number | null; companionNickname?: string | null; companionAvatar?: string | null; displayName: string; unitName: string; quantity: number; itemTotal: string; surchargeAmount?: number | string | null }[];
  totalAmount?: string | number;
}

/** 麦序排队条目（对齐 PC 端 ChannelMicEntry / 后端 ChannelMicQueueEntryDTO） */
export interface ChannelMicQueueEntry {
  userId: string;
  /** 本次排队标识：审批操作凭它定位条目 */
  entryId: string;
  /** 连麦申请或满麦等待（后端 ChannelMicQueueTypeEnum），历史快照可能缺省 */
  type?: "APPLY" | "FULL_WAIT";
  /** WAIT_APPROVAL 待审批 / WAIT_SEAT 等待空位 / WAIT_CONFIRM 待本人确认 */
  state: string;
  /** 指定席位，未指定时由服务端按可用席位选择 */
  requestedSeatNo?: number;
  /** WAIT_CONFIRM 时已预留但尚未占用的席位 */
  offerSeatNo?: number;
  /** 本轮确认标识（确认上麦时随 CONFIRM 回传） */
  offerId?: string;
  /** WAIT_CONFIRM 本轮确认截止时间戳（毫秒）：客户端倒计时展示口径，超时顺延推进由服务端决定 */
  offerExpiresAt?: number;
}

export interface ChannelMicState {
  roomId: string;
  roomVersion: string | number;
  stateVersion: number;
  micCount: number;
  micMode: "FREE" | "QUEUE";
  queueLimit: number;
  seats: { seatNo: number; userId: string; micId: string; muted: boolean }[];
  queue: ChannelMicQueueEntry[];
}

/** 跨房移动凭证（对齐 PC 端 ChannelMove）：IM 命令消息与 /move 系列接口共用 */
export interface ChannelMove {
  /** 被移动成员 */
  userId: string;
  /** 发起移动的管理员 */
  operatorUserId: string;
  /** 发起方所在房（接收端校验自己仍在原房才弹确认） */
  fromRoomId: string;
  fromRoomVersion: string;
  /** 目标房 */
  roomId: string;
  roomVersion: string;
  /** 移动令牌：claim/join(moveToken)/complete 全链路凭证 */
  token: string;
  /** 过期时间戳（毫秒），到期后端自动作废邀请 */
  expiresAt: number;
  /** true=需要本人同意的移动邀请；false/缺省=管理直拉 */
  invitation?: boolean;
  targetRoomName?: string;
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

/** 已上架的房间背景主题（对齐 PC 端 ChannelBackgroundOption / 后端 ChannelBackgroundOptionVO） */
export interface ChannelBackgroundOption {
  /** 背景主题 ID（后端 Long 序列化为字符串） */
  id: string;
  themeName: string;
  /** 移动端背景图（后台配置必填），预览与房间实际背景同源 */
  mobileImageUrl?: string;
  pcImageUrl?: string;
  /** 是否平台默认主题（后台全局配置的默认主题 ID） */
  isDefault: boolean;
}

/** 频道房呼叫接待状态（对齐 PC 端 ChannelReceptionState / 后端 ChannelReceptionStateVO） */
export interface ChannelReceptionState {
  /** 本俱乐部接待是否已在房（在房则不展示呼叫入口） */
  receptionPresent: boolean;
  /** 是否处于呼叫中（60s 冷却期内） */
  calling: boolean;
  /** 当前用户是否可发起呼叫（无接待在房、冷却结束、非管理岗） */
  canCall: boolean;
  /** 呼叫冷却剩余毫秒，呼叫中即倒计时剩余 */
  remainingCooldownMillis: number;
  /** 本轮呼叫标识，呼叫中非空 */
  callId: string | null;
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

function requireMicState(state: ChannelMicState): ChannelMicState {
  if (!state || !Array.isArray(state.seats) || !Array.isArray(state.queue) || !Number.isInteger(state.micCount) || state.micCount < 0 || state.micCount > 100 || !Number.isFinite(state.stateVersion) || state.roomId == null || state.roomVersion == null || state.seats.some((seat) => !seat || typeof seat !== "object") || state.queue.some((entry) => !entry || typeof entry !== "object")) {
    throw new Error("麦位状态数据异常，请稍后重试");
  }
  return state;
}

export const channelRoomApi = {
  async pendingOrders(token: string, cursor?: string) {
    const suffix = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
    const response = await apiClient<ApiEnvelope<{ items: ChannelOrderInvite[]; nextCursor: string | null }>>(`/client/v1/room-order/invites/pending?limit=50${suffix}`, { method: "GET", token });
    if (response.code !== "SUCCESS" || !response.data) {
      throw new Error(response.info || "待支付邀请加载失败");
    }
    return response.data;
  },
  async orderInvite(inviteId: string, token: string) {
    const response = await apiClient<ApiEnvelope<ChannelOrderInvite>>(`/client/v1/room-order/invites/${encodeURIComponent(inviteId)}`, { method: "GET", token });
    if (response.code !== "SUCCESS" || !response.data) {
      throw new Error(response.info || "发单通知加载失败");
    }
    return response.data;
  },
  /** 接待取消整组代客订单（后端校验接待岗位、在房与未支付状态）；成功后气泡随房间轮询/事件刷新 */
  async cancelOrderInvite(inviteId: string, token: string) {
    const response = await apiClient<ApiEnvelope<unknown>>(`/client/v1/room-order/invites/${encodeURIComponent(inviteId)}/cancel`, { method: "POST", token });
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "取消订单失败，请稍后重试");
    }
    return response;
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
  preflight(roomId: string, requestId: string, token: string, password?: string, moveToken?: string) {
    // moveToken 为被移动成员的准入凭证（对齐 PC 端 ChannelJoinAction），不代替容量/名单门禁
    return channelPost<ChannelRoom>("/client/v1/channel/rooms/preflight", token, { roomId, requestId, password, moveToken });
  },
  join(roomId: string, requestId: string, token: string, password?: string, moveToken?: string) {
    return channelPost<ChannelRoom>("/client/v1/channel/rooms/join", token, { roomId, requestId, password, moveToken });
  },
  micState(roomId: string, token: string) {
    return channelPost<ChannelMicState>("/client/v1/channelRoom/mic/state", token, { roomId }).then(requireMicState);
  },
  members(roomId: string, token: string) {
    // 对齐 PC 端 ChannelMember：sex 用于性别图标，birth（yyyy-MM-dd）由前端按当前日期算年龄展示
    return channelPost<ChannelMemberSnapshot[]>("/client/v1/channel/rooms/members", token, { roomId });
  },
  /** 当前用户在目标频道房的操作权限（对齐 PC 端 useClubChannel.permissions，实时查岗位表） */
  permissions(roomId: string, token: string) {
    return channelPost<ChannelRoomPermissions>("/client/v1/channel/rooms/permissions", token, { roomId });
  },
  /** 已上架房间背景主题（对齐 PC 端 useChannelRoom.backgroundOptions） */
  backgroundOptions(token: string) {
    return channelPost<ChannelBackgroundOption[]>("/client/v1/channel/room/background/options", token, {});
  },
  /** 频道房呼叫接待状态：接待在房/呼叫中/可呼叫判定由后端按房间实例与岗位实时计算 */
  receptionState(roomId: string, roomVersion: string | number, token: string) {
    return channelPost<ChannelReceptionState>("/client/v1/channel/room/reception/state", token, { roomId, roomVersion });
  },
  /** 发起呼叫接待：实例内全局唯一，60s 冷却内重复发起会被后端拒绝 */
  callReception(roomId: string, roomVersion: string | number, token: string) {
    return channelPost<ChannelReceptionState>("/client/v1/channel/room/reception/call", token, { roomId, roomVersion });
  },
  /** 接待端确认呼叫仍有效（呼叫已结束/本人已非接待时返回 false，通知不再弹） */
  isReceptionNoticeActive(roomId: string, roomVersion: string | number, callId: string, token: string) {
    return channelPost<boolean>("/client/v1/channel/room/reception/notice/active", token, { roomId, roomVersion, callId });
  },
  operateMic(roomId: string, roomVersion: string | number, token: string, action: { type: string; seatNo?: number; micId?: string; entryId?: string; offerId?: string; userId?: string; muted?: boolean }) {
    return channelPost<ChannelMicState>("/client/v1/channelRoom/mic", token, { ...action, roomId, roomVersion }).then(requireMicState);
  },
  /** 管理员一键拒绝全部待审批连麦申请（对齐 PC 端 useChannelRoom.rejectAllMicApplications），返回最新麦位快照 */
  rejectAllMic(roomId: string, roomVersion: string | number, token: string) {
    return channelPost<ChannelMicState>("/client/v1/channelRoom/mic/rejectAll", token, { roomId, roomVersion }).then(requireMicState);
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
  /**
   * 管理员发起成员移动邀请（对齐 PC 端 useChannelRoom.inviteMove）：
   * roomId/roomVersion 为发起方所在房（expectedFrom* 同源校验防并发切房），目标成员确认后完成跨房迁移
   */
  async inviteMove(fromRoomId: string, fromRoomVersion: string | number, token: string, targetRoomId: string, targetUserId: string) {
    const response = await apiClient<ApiEnvelope<unknown>>(
      "/client/v1/channelRoom/move/invite",
      {
        method: "POST",
        token,
        body: {
          action: {
            roomId: targetRoomId,
            userId: targetUserId,
            expectedFromRoomId: fromRoomId,
            expectedFromRoomVersion: fromRoomVersion,
          },
        },
      },
    );
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "发送移动邀请失败，请重试");
    }
  },
  /** 被移动成员领取移动令牌（对齐 PC 端 useChannelRoom.claimMove），领取后原邀请失效 */
  claimMove(accessToken: string, token: string) {
    return channelPost<ChannelMove>("/client/v1/channelRoom/move/claim", accessToken, { token });
  },
  /** 移动结果回报（对齐 PC 端 useChannelRoom.completeMove）：success 表示是否实际进入目标房 */
  async completeMove(accessToken: string, token: string, success: boolean) {
    const response = await apiClient<ApiEnvelope<unknown>>(
      "/client/v1/channelRoom/move/complete",
      { method: "POST", token: accessToken, body: { action: { token, success } } },
    );
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "移动结果回报失败");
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
