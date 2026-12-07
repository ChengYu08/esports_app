import type { AvatarFrame } from "./avatar";
import type { UserBadge } from "./user-badge";

/** 用户当前佩戴的装扮，字段缺省时表示接口未提供该信息。 */
export type UserAppearance = {
  avatarFrame?: AvatarFrame | null;
  card?: AvatarFrame | null;
  chatBubble?: AvatarFrame | null;
  giftBanner?: AvatarFrame | null;
  badges?: UserBadge[] | null;
};
