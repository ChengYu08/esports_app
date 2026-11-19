import { apiClient } from "@/core/network/api-client";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { leaveVoiceChatRoom } from "./voice-room-rongcloud";
import { leaveVoiceRtc } from "./voice-room-rtc";
import { useVoiceRoomSessionStore } from "./voice-room-session";
import type { VoiceRoomDetail } from "./voice-room.types";

type Occupancy = {
  room?:
    | (VoiceRoomDetail & {
        id: string | number;
        roomType: "PERSONAL" | "CHANNEL";
      })
    | null;
  state?: "ACTIVE" | "JOINING" | "SWITCHING";
  currentSession: boolean;
  releaseRequired: boolean;
  switchAllowed: boolean;
  message?: string;
};

let occupancyRequest: { token: string; task: Promise<Occupancy> } | null = null;

/** 统一语音交接请求，不把业务包络误认为房间。 */
async function sessionRequest<T>(
  path: string,
  token: string,
  action?: unknown,
): Promise<T> {
  if (path !== "occupancy/check") {
    occupancyRequest = null;
  }
  const response = await apiClient<{ code: string; info?: string; data: T }>(
    `/client/v1/voiceRoom/${path}`,
    {
      method: "POST",
      token,
      body: action ? { action } : {},
      timeoutMs: 10_000,
    },
  );
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "语音设备状态查询失败");
  }
  return response.data;
}

/** 进房、恢复和释放检查合并同一会话的在途查询，不缓存交接状态。 */
export function checkVoiceOccupancy(token: string): Promise<Occupancy> {
  if (occupancyRequest?.token === token) {
    return occupancyRequest.task;
  }
  const task = sessionRequest<Occupancy>("occupancy/check", token).finally(
    () => {
      if (occupancyRequest?.task === task) {
        occupancyRequest = null;
      }
    },
  );
  occupancyRequest = { token, task };
  return task;
}

let entering: Promise<VoiceRoomDetail | null> | null = null;

/** 只读账号占用，供退出、派单和跨房确认使用，不抢占原设备语音。 */
export async function getOccupiedVoiceRoom(
  token: string,
): Promise<VoiceRoomDetail | null> {
  occupancyRequest = null;
  const occupancy = await checkVoiceOccupancy(token);
  if (useAuthStore.getState().accessToken !== token) {
    throw new Error("登录状态已变化，请重试");
  }
  if (occupancy.room?.roomType === "CHANNEL") {
    throw new Error(
      occupancy.message || "检测到PC端正在频道房间中，请先在PC端退房",
    );
  }
  return occupancy.room ?? null;
}

/** 显式进房前确认跨设备接续；登录、后台恢复不会主动发起交接。 */
export function ensureVoiceDevice(
  token: string,
  expectedRoom?: { id: string | number; roomVersion: string | number },
): Promise<VoiceRoomDetail | null> {
  if (entering) {
    return entering;
  }
  entering = (async () => {
    // 切回本设备前收齐本地清理，避免旧leave影响本设备新接入的SDK。
    await releaseTask;
    occupancyRequest = null;
    let occupancy = await checkVoiceOccupancy(token);
    if (useAuthStore.getState().accessToken !== token) {
      throw new Error("登录状态已变化，请重试");
    }
    const room = occupancy.room;
    if (!room) {
      return null;
    }
    if (
      expectedRoom &&
      (String(room.id) !== String(expectedRoom.id) ||
        String(room.roomVersion) !== String(expectedRoom.roomVersion))
    ) {
      throw new Error("当前开黑房已变化，请重新确认切换");
    }
    if (room.roomType === "CHANNEL") {
      throw new Error(
        occupancy.message || "检测到PC端正在频道房间中，请先在PC端退房",
      );
    }
    if (occupancy.currentSession && occupancy.state !== "SWITCHING") {
      return room;
    }
    if (occupancy.releaseRequired) {
      await checkVoiceDeviceRelease(token, true, occupancy);
    }
    if (occupancy.state === "SWITCHING") {
      throw new Error(occupancy.message || "设备切换状态已变化，请重新确认");
    }
    if (!occupancy.switchAllowed) {
      throw new Error(occupancy.message || "请先在原设备退出当前房间");
    }
    const confirmed = await useAppConfirm.getState().confirm({
      title: "切换语音设备",
      message: `你正在另一设备的「${room.roomName || "开黑房"}」中开黑，是否在本设备继续？切换不会解散房间。`,
      confirmText: "切换",
      cancelText: "取消",
    });
    if (!confirmed) {
      throw new Error("已取消设备切换");
    }
    await releaseTask;
    if (useAuthStore.getState().accessToken !== token) {
      throw new Error("登录状态已变化，请重试");
    }
    occupancy = await sessionRequest<Occupancy>("session/switch", token, {
      roomId: room.id,
      roomVersion: room.roomVersion,
    });
    if (
      !occupancy.currentSession ||
      occupancy.state === "SWITCHING" ||
      !occupancy.room ||
      String(occupancy.room.id) !== String(room.id) ||
      String(occupancy.room.roomVersion) !== String(room.roomVersion)
    ) {
      throw new Error(occupancy.message || "房间归属已变化，请重新确认");
    }
    if (useAuthStore.getState().accessToken !== token) {
      throw new Error("登录状态已变化，请重试");
    }
    return occupancy.room || null;
  })().finally(() => {
    entering = null;
  });
  return entering;
}

let releaseTask: Promise<void> | null = null;
let releasePending = false;

/** 通知到达后补查最新归属，不能复用通知前已经发出的查询结果。 */
export async function refreshVoiceDevice(token: string) {
  const expected = useVoiceRoomSessionStore.getState();
  occupancyRequest = null;
  await releaseTask?.catch(() => undefined);
  const current = useVoiceRoomSessionStore.getState();
  if (
    useAuthStore.getState().accessToken === token &&
    current.activeRoom === expected.activeRoom &&
    current.joiningRoom === expected.joiningRoom
  ) {
    await checkVoiceDeviceRelease(token, true);
  }
}

/** 原设备只清理SDK和页面，保留登录、私聊、房主和接待关系。 */
export function checkVoiceDeviceRelease(
  token: string,
  force = false,
  snapshot?: Occupancy,
): Promise<void> {
  if (releaseTask) {
    return releaseTask;
  }
  if (entering && !snapshot) {
    return Promise.resolve();
  }
  const localState = useVoiceRoomSessionStore.getState();
  if (
    !force &&
    !localState.activeRoom &&
    !localState.joiningRoom &&
    !releasePending
  ) {
    return Promise.resolve();
  }
  releaseTask = (async () => {
    const occupancy = snapshot ?? (await checkVoiceOccupancy(token));
    if (useAuthStore.getState().accessToken !== token) {
      return;
    }
    const state = useVoiceRoomSessionStore.getState();
    // 消息接收时的本地连接可能已换过，旧查询不能清理新的加入任务或房间快照。
    if (
      state.activeRoom !== localState.activeRoom ||
      state.joiningRoom !== localState.joiningRoom
    ) {
      return;
    }
    const local = state.activeRoom || state.joiningRoom;
    if (
      !occupancy.releaseRequired &&
      (!force || !local || occupancy.currentSession)
    ) {
      releasePending = false;
      return;
    }
    // 新端可能已跨房，原频道被踢线时仍应清理本设备持有的旧连接。
    releasePending = occupancy.releaseRequired;
    const room = occupancy.room;
    if (local) {
      useVoiceRoomSessionStore.setState({
        activeRoom: null,
        joiningRoom: null,
        lastKickedRoom: local,
        microphoneMuted: true,
      });
      showToast("开黑已切换到其他设备");
    }
    await leaveVoiceRtc();
    const afterRtc = useVoiceRoomSessionStore.getState();
    if (
      useAuthStore.getState().accessToken !== token ||
      afterRtc.activeRoom ||
      afterRtc.joiningRoom
    ) {
      return;
    }
    const rongChatroomId = local?.rongChatroomId ?? room?.rongChatroomId;
    if (rongChatroomId) {
      await leaveVoiceChatRoom(rongChatroomId);
    }
    if (useAuthStore.getState().accessToken !== token) {
      return;
    }
    if (occupancy.releaseRequired && room) {
      await sessionRequest("session/switch/release", token, {
        roomId: room.id,
        roomVersion: room.roomVersion,
      });
    }
    releasePending = false;
  })().finally(() => {
    releaseTask = null;
  });
  return releaseTask;
}

/** 两个SDK完成接入后确认归属。 */
export function confirmVoiceDevice(
  token: string,
  roomId: string,
  roomVersion: string | number,
) {
  return sessionRequest("session/confirm", token, { roomId, roomVersion });
}

/** 普通登出按当前归属离房；交接来源和已失去归属的端不能解散原房。 */
export async function leaveVoiceBeforeLogout(token: string) {
  const occupancy = await checkVoiceOccupancy(token);
  if (
    !occupancy.room ||
    !occupancy.currentSession ||
    occupancy.state === "SWITCHING"
  ) {
    return;
  }
  const room = occupancy.room;
  const owner =
    room.roomType !== "CHANNEL" &&
    String(room.creatorUserId) === String(useAuthStore.getState().user?.id);
  const operation = owner ? "destroy" : "leave";
  await sessionRequest(
    `${encodeURIComponent(String(room.id))}/${operation}?roomVersion=${encodeURIComponent(String(room.roomVersion))}`,
    token,
  );
}
