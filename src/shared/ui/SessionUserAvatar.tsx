import { useAuthStore } from "@esports/auth";

import { selectOwnAvatarFrame } from "./avatar-frame-selection";
import { UserAvatar, type UserAvatarProps } from "./UserAvatar";

export type SessionUserAvatarProps = UserAvatarProps & {
  /** 要展示的用户 ID，用于判断是否为当前登录用户。 */
  userId?: string | number | null;
};

/** 本人使用实时佩戴状态；其他用户使用调用方传入的数据。 */
export function SessionUserAvatar({ userId, frame, ...props }: SessionUserAvatarProps) {
  const ownFrame = useAuthStore((state) => selectOwnAvatarFrame(state, userId));
  const isSelf = useAuthStore((state) => Boolean(state.accessToken && state.user && userId != null && state.user.id === String(userId)));
  return <UserAvatar {...props} frame={isSelf ? ownFrame : frame} />;
}
