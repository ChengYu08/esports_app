import { useAuthStore } from "@esports/auth";
import { router } from "expo-router";
import { apiClient } from "@/core/network/api-client";
import type { ChannelRoom } from "@/features/channel/api/channel.api";
import { parseQuickMatchRoomShare, type QuickMatchRoomShareCardData } from "@/features/message/quick-match-room-share-message";
import { appendCachedVoiceChatMessage } from "@/features/voice-room/voice-room-message-cache";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { parseServerDateTime } from "@/shared/time/server-date";

type ShareReceipt = { id: string; accountId: string; targetRoomId: string; card: QuickMatchRoomShareCardData };
let receipt: ShareReceipt | null = null;
let sequence = 0;
let guidedDeparture: { requestNo: string; accountId: string } | null = null;

/** 匹配页留在导航栈时，派单结束不能打断已经点击的频道引导。 */
export function isNoGrabChannelDeparture(requestNo: string) {
  return guidedDeparture?.requestNo === requestNo
    && guidedDeparture.accountId === String(useAuthStore.getState().user?.id);
}

export function clearNoGrabChannelDeparture(requestNo: string) {
  if (guidedDeparture?.requestNo === requestNo) {
    guidedDeparture = null;
  }
}

/** 按钮点击后先由后端发送，成功后关闭引导并进入房间；其它进房流程不会调用。 */
export async function enterNoGrabChannel(
  requestNo: string, clubId: string, room: ChannelRoom, channelId: string,
  onSent: () => void, isCurrent: () => boolean,
): Promise<boolean> {
  const account = useAuthStore.getState();
  const token = account.accessToken;
  const accountId = String(account.user?.id || "");
  if (!token || !accountId || !requestNo || !channelId) {
    throw new Error("登录或派单信息不完整，请重新打开引导");
  }
  const requestSequence = ++sequence;
  const id = `room-share-${Date.now()}-${requestSequence}`;
  const valid = () => sequence === requestSequence && isCurrent()
    && useAuthStore.getState().accessToken === token && String(useAuthStore.getState().user?.id || "") === accountId;
  guidedDeparture = { requestNo, accountId };
  try {
    const response = await apiClient<{ code?: string; info?: string; data?: { eventId: string; alreadySent: boolean; card: unknown } }>(
      "/client/v1/quickMatch/shareToChannelRoom", {
        method: "POST", token, body: { action: { requestNo, roomId: String(room.id) } },
      },
    );
    if (!valid()) {
      if (sequence === requestSequence) {
        clearNoGrabChannelDeparture(requestNo);
      }
      return false;
    }
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "派单卡片发送失败，请重试");
    }
    const card = parseQuickMatchRoomShare(response.data?.card);
    if (!card || card.eventId !== response.data?.eventId || card.requestNo !== requestNo || card.buyerUserId !== accountId) {
      throw new Error("派单卡片回执不完整，请重试");
    }
    receipt = { id, accountId, targetRoomId: String(room.id), card };
    onSent();
    router.push({ pathname: "/club/channel-lobby", params: { clubId, channelId, roomId: String(room.id), roomShareId: id } });
    return true;
  } catch (error) {
    if (receipt?.id === id) {
      receipt = null;
    }
    if (sequence === requestSequence) {
      clearNoGrabChannelDeparture(requestNo);
    }
    throw error;
  }
}

/** 仅补显后端已发送记录，不调用发送接口，云端消息到达后按 eventId 合并。 */
export function displayRoomShareReceipt(id: string, room: ChannelRoom): boolean {
  const current = receipt;
  const accountId = String(useAuthStore.getState().user?.id || "");
  const active = useVoiceRoomSessionStore.getState().activeRoom;
  if (!current || current.id !== id || current.accountId !== accountId
    || current.targetRoomId !== String(room.id) || active?.roomId !== String(room.id) || !room.rongChatroomId) {
    return false;
  }
  const card = current.card;
  const sentAt = parseServerDateTime(card.sentAt);
  appendCachedVoiceChatMessage(room.rongChatroomId, {
    id: card.eventId, userId: card.buyerUserId, nickname: card.buyerNickname, avatar: card.buyerAvatar,
    text: card.content || "", quickMatchShare: card, kind: "chat",
    sentAt: Number.isFinite(sentAt) ? sentAt : Date.now(),
  });
  receipt = null;
  return true;
}

/** 离开目标页面只回收展示回执，已经发送的房间消息不受影响。 */
export function clearRoomShareReceiptOutsideChannel(pathname: string) {
  if (pathname !== "/club/channel-lobby") {
    receipt = null;
  }
}

useAuthStore.subscribe((state, previous) => {
  if (state.accessToken !== previous.accessToken || String(state.user?.id) !== String(previous.user?.id)) {
    sequence++;
    receipt = null;
    guidedDeparture = null;
  }
});
