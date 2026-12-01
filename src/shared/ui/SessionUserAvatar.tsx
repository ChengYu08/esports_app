import { useAuthStore } from "@esports/auth";

import { selectOwnAvatarFrame } from "./avatar-frame-selection";
import { UserAvatar, type UserAvatarProps } from "./UserAvatar";

export type SessionUserAvatarProps = UserAvatarProps & {
  /** 要展示的用户 ID，用于判断是否为当前登录用户。 */
  userId?: string | number | null;
};

/** 有明确头像框时使用传入数据；否则仅对当前登录用户读取实时佩戴状态。 */
export function SessionUserAvatar({ userId, frame, ...props }: SessionUserAvatarProps) {
  const ownFrame = useAuthStore((state) => selectOwnAvatarFrame(state, userId));
  return <UserAvatar {...props} frame={frame === undefined ? ownFrame : frame} />;
}
