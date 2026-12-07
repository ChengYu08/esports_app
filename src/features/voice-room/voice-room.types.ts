import type { QuickMatchRoomShareCardData } from '@/features/message/quick-match-room-share-message';
import type { AvatarFrame } from '@/types/avatar';
import type { UserAppearance } from '@/types/user-appearance';
import type { RoomGiftOrder } from "@/features/gift/gift.api";

export type VoiceRoomMemberRole = 'owner' | 'service' | 'player' | 'guest';

export type VoiceRoomMember = {
  userId: string;
  nickname: string;
  avatar?: string;
  appearance?: UserAppearance | null;
  role?: VoiceRoomMemberRole;
  micOpen?: boolean;
  speaking?: boolean;
};

export type VoiceRoomMessage = {
  id: string;
  userId?: string;
  nickname?: string;
  avatar?: string;
  avatarFrame?: AvatarFrame | null;
  /**
   * 发送者角色快照（发出时刻的岗位名称与岗位码，如 接待 / 语聊接待）。
   * 历史气泡按它展示角色标签——是发出那一刻的定格，不随成员进出或之后的岗位调整而变化
   */
  roleName?: string;
  roleCode?: string;
  text: string;
  imageUrl?: string;
  orderInviteId?: string;
  orderInviteSummary?: string;
  quickMatchShare?: QuickMatchRoomShareCardData;
  kind?: 'notice' | 'system' | 'chat' | 'gift';
  gift?: RoomGiftOrder;
  sentAt: number;
};

export type VoiceRoomDetail = {
  id?: string | number;
  roomId?: string;
  voiceRoomId?: string | number;
  roomInfo?: VoiceRoomDetail;
  room?: VoiceRoomDetail;
  result?: VoiceRoomDetail;
  data?: VoiceRoomDetail | null;
  roomVersion: string | number;
  roomType?: 'PERSONAL' | 'CHANNEL';
  roomName?: string;
  roomStatus?: number;
  rongChatroomId?: string;
  rtcChannelName?: string;
  creatorUserId?: string | number;
  clubId?: string | number;
  channelId?: string | number;
  serviceUserId?: string | number;
  members?: VoiceRoomMember[];
};

export type VoiceRoomJoinPrepare = VoiceRoomDetail & {
  rongChatroomId: string;
  roomVersion: string | number;
  rtcChannelName?: string;
};

/** /voiceRoom/{roomId}/members 返回的成员快照（融云实时成员，作对账校准基线） */
export type VoiceRoomMembersSnapshot = {
  roomVersion: string | number;
  members: VoiceRoomMember[];
};

export type VoiceRoomRtcToken = {
  accessStatus?: 'READY' | 'ROOM_CLOSED' | 'ROOM_VERSION_CHANGED' | 'NOT_IN_CHATROOM' | 'KICKED_BANNED' | string;
  /** 准入被拒时服务端给出的原因文案 */
  accessMessage?: string;
  appId?: string;
  token?: string;
  rtcToken?: string;
  channelName?: string;
  rtcChannelName?: string;
  uid?: string | number;
  agoraUid?: string | number;
  role?: 'BROADCASTER' | 'AUDIENCE' | string;
};

