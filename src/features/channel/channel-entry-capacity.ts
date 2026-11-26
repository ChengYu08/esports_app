import { randomUUID } from "expo-crypto";

import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { channelRoomApi, fetchClubChannelDirectory, getChannelRoomCandidates } from "./api/channel.api";

/** 入场前检查满员；密码及其他准入错误仍交由原有进房流程处理。 */
export async function checkChannelEntryCapacity(clubId: string, channelId: string, token: string, roomId?: string) {
  const active = useVoiceRoomSessionStore.getState().activeRoom;
  if (active?.roomType === "CHANNEL" && (roomId ? active.roomId === roomId : String(active.clubId) === clubId && String(active.channelId) === channelId)) {
    return;
  }
  const directory = await fetchClubChannelDirectory(clubId);
  if (!directory || !directory.enabled || String(directory.id) !== channelId) {
    throw new Error("该俱乐部未开放频道大厅");
  }
  const candidates = getChannelRoomCandidates(directory);
  const target = roomId ? directory.nodes.find((node) => node.nodeType === "ROOM" && String(node.roomId) === roomId)?.room : undefined;
  const targets = roomId ? (target ? [target] : []) : candidates;
  if (!targets.length) {
    throw new Error(roomId ? "房间已下架，请选择其他房间" : "频道暂无房间，请联系俱乐部");
  }
  for (const target of targets) {
    try {
      await channelRoomApi.preflight(String(target.id), randomUUID(), token);
      return;
    } catch (error) {
      if (error instanceof Error && error.message === "房间人数已满") {
        continue;
      }
      // 需要密码时保留原有输密流程；其他错误在入口直接提示。
      if (error instanceof Error && (error.message === "请输入房间密码" || error.message.startsWith("房间密码已锁定") || error.message.startsWith("密码错误次数已达"))) {
        return;
      }
      throw error;
    }
  }
  throw new Error(roomId ? "房间人数已满" : "频道人数已满");
}
