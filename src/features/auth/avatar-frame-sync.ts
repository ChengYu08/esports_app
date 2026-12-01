import { useAuthStore, type AvatarFrame } from "@esports/auth";

import { clientAuthApi } from "./client-auth.api";

let revision = 0;

useAuthStore.subscribe((state, previous) => {
  if (state.accessToken !== previous.accessToken || state.user?.id !== previous.user?.id) {
    revision += 1;
  }
});

export function getAvatarFrameRevision() {
  return revision;
}

/** 作废此前发出的头像框刷新请求，避免旧响应覆盖刚完成的佩戴操作。 */
export function invalidateAvatarFrameRefresh() {
  revision += 1;
}

export function setCurrentAvatarFrame(token: string, userId: string, frame: AvatarFrame | null) {
  const current = useAuthStore.getState();
  if (current.accessToken !== token || current.user?.id !== userId) {
    return;
  }
  invalidateAvatarFrameRefresh();
  useAuthStore.setState((state) => {
    if (state.accessToken !== token || state.user?.id !== userId) {
      return state;
    }
    return { user: { ...state.user, avatarFrame: frame } };
  });
}

/** 回到前台时校正跨设备的佩戴状态；缺失字段时保留现有状态。 */
export async function refreshCurrentAvatarFrame() {
  const { accessToken, user } = useAuthStore.getState();
  if (!accessToken || !user) {
    return;
  }
  const requestRevision = ++revision;
  const profile = await clientAuthApi.fetchCurrentUser(accessToken);
  const appearance = profile.memberOverview?.memberUserBenefits?.appearance;
  const frame = appearance?.avatarFrame;
  const badges = appearance?.badges;
  if (requestRevision !== revision || (frame === undefined && badges === undefined) || String(profile.id) !== user.id) {
    return;
  }
  useAuthStore.setState((state) => {
    if (state.accessToken !== accessToken || state.user?.id !== user.id) {
      return state;
    }
    return { user: { ...state.user, avatarFrame: frame === undefined ? state.user.avatarFrame : frame, badges: badges === undefined ? state.user.badges : badges } };
  });
}
