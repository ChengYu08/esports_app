import { useAuthStore } from "@esports/auth";
import { router } from "expo-router";
import { apiClient } from "@/core/network/api-client";
import type { ChannelRoom } from "@/features/channel/api/channel.api";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";

type ShareIntent = {
  id: string;
  accountId: string;
  token: string;
  requestNo: string;
  targetRoomId: string;
  state: "WAITING_JOIN" | "SENDING" | "FAILED";
};

// 仅保存在本次应用运行内；刷新、普通进房和重连不恢复分享任务。
let intent: ShareIntent | null = null;
let sequence = 0;
let guidedDeparture: { requestNo: string; accountId: string } | null = null;

/** 匹配页留在导航栈时，派单结束不能把引导后的频道页返回掉。 */
export function isNoGrabChannelDeparture(requestNo: string) {
  return guidedDeparture?.requestNo === requestNo
    && guidedDeparture.accountId === String(useAuthStore.getState().user?.id);
}

export function clearNoGrabChannelDeparture(requestNo: string) {
  if (guidedDeparture?.requestNo === requestNo) {
    guidedDeparture = null;
  }
}

/** 只供无人抢单弹窗确认按钮调用，普通入口不创建该意图。 */
export function enterNoGrabChannel(requestNo: string, clubId: string, room: ChannelRoom, channelId: string) {
  const account = useAuthStore.getState();
  if (!account.accessToken || !account.user?.id || !requestNo || !channelId) {
    return;
  }
  const id = `no-grab-${Date.now()}-${++sequence}`;
  intent = { id, accountId: String(account.user.id), token: account.accessToken, requestNo,
    targetRoomId: String(room.id), state: "WAITING_JOIN" };
  guidedDeparture = { requestNo, accountId: String(account.user.id) };
  try {
    router.push({ pathname: "/club/channel-lobby", params: { clubId, channelId, roomId: String(room.id), noGrabEntryId: id } });
  } catch (error) {
    cancelNoGrabRoomShare(id);
    clearNoGrabChannelDeparture(requestNo);
    throw error;
  }
}

export function cancelNoGrabRoomShare(id: string | undefined) {
  if (id && intent?.id === id) {
    intent = null;
  }
}

/** 入房尝试结束但未成功时销毁意图，发送失败仅允许本次手动重试。 */
export function cancelWaitingNoGrabRoomShare(id: string | undefined) {
  if (id && intent?.id === id && intent.state === "WAITING_JOIN") {
    intent = null;
  }
}

/** 目标页未能挂载时也由根宿主回收，返回旧链接不能重新触发。 */
export function cancelNoGrabRoomShareOutsideChannel(pathname: string) {
  if (pathname !== "/club/channel-lobby") {
    intent = null;
  }
}

/** 本次引导的进房完成回调；校验账号和实际房间后同步抢占，防止重复回调。 */
export async function shareNoGrabRoomAfterJoined(id: string, room: ChannelRoom, retry = false): Promise<boolean> {
  const current = intent;
  const account = useAuthStore.getState();
  if (!current || current.id !== id) {
    return false;
  }
  if (account.accessToken !== current.token || String(account.user?.id) !== current.accountId
    || String(room.id) !== current.targetRoomId) {
    cancelNoGrabRoomShare(id);
    return false;
  }
  if (current.state !== (retry ? "FAILED" : "WAITING_JOIN")) {
    return false;
  }
  const active = useVoiceRoomSessionStore.getState().activeRoom;
  if (!active || active.roomId !== current.targetRoomId) {
    cancelNoGrabRoomShare(id);
    return false;
  }
  current.state = "SENDING";
  try {
    const response = await apiClient<{ code?: string; info?: string }>("/client/v1/quickMatch/shareToChannelRoom", {
      method: "POST", token: current.token,
      body: { action: { requestNo: current.requestNo, roomId: String(room.id) } },
    });
    if (response.code !== "SUCCESS") {
      throw new Error(response.info || "派单卡片发送失败，请重试");
    }
    cancelNoGrabRoomShare(id);
    return true;
  } catch (error) {
    if (intent === current) {
      current.state = "FAILED";
    }
    throw error;
  }
}

// 退出账号及换账号立即销毁，不能在下一账号进房时恢复。
useAuthStore.subscribe((state, previous) => {
  if (state.accessToken !== previous.accessToken || String(state.user?.id) !== String(previous.user?.id)) {
    intent = null;
    guidedDeparture = null;
  }
});
