import type { AvatarFrame } from "@/types/avatar";

/** 仅凭用户 ID 判断是否为本人，未登录或身份缺失时不展示本人的头像框。 */
export function selectOwnAvatarFrame(
  state: { accessToken: string | null; user: { id: string; avatarFrame?: AvatarFrame | null } | null },
  userId?: string | number | null,
): AvatarFrame | null | undefined {
  if (!state.accessToken || !state.user || userId == null || state.user.id !== String(userId)) {
    return undefined;
  }
  return state.user.avatarFrame;
}
