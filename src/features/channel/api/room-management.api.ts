import { apiClient } from "@/core/network/api-client";
import type { ChannelRoom } from "./channel.api";

type Envelope<T> = { code?: string; info?: string; data?: T | null };
export type RoomConfig = { room: ChannelRoom & { capacity?: number }; password?: string; roomCapacityMin: number; roomCapacityMax: number; micCountMin: number; micCountMax: number; micQueueLimit: number };
export type RoomMember = { id?: string; userId: string; nickname?: string; headImage?: string; signature?: string; roomId?: string; roomVersion?: string; roomName?: string };
type Page<T> = { records: T[]; total: number };

async function request<T>(path: string, token: string, body: object): Promise<T> {
  const result = await apiClient<Envelope<T>>(`/client/v1/channelRoom${path}`, { method: "POST", token, body });
  if (result.code !== "SUCCESS") {
    throw new Error(result.info || "操作失败，请稍后重试");
  }
  return result.data as T;
}
export const roomManagementApi = {
  config: (roomId: string, token: string) => request<RoomConfig>("/config/get", token, { action: { roomId } }),
  save: (roomId: string, token: string, patch: object) => request<void>("/config/save", token, { action: { ...patch, roomId } }),
  blacklist: (roomId: string, token: string, page: number, userId = "") => request<Page<RoomMember>>("/blacklist/list", token, { page, pageSize: 20, action: { roomId, ...(userId ? { userId } : {}) } }),
  addBlacklist: (roomId: string, token: string, userId: string) => request<void>("/blacklist/add", token, { action: { roomId, userId } }),
  removeBlacklist: (token: string, id: string) => request<void>("/blacklist/remove", token, { action: { id } }),
  candidates: (roomId: string, token: string) => request<RoomMember[]>("/move/candidates", token, { action: { roomId } }),
  move: (roomId: string, token: string, member: RoomMember) => request<{ token: string }>("/move", token, { action: { roomId, userId: member.userId, expectedFromRoomId: member.roomId, expectedFromRoomVersion: member.roomVersion } }),
};
