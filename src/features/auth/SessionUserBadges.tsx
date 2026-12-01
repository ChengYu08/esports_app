import { useAuthStore } from "@esports/auth";
import type { StyleProp, ViewStyle } from "react-native";

import { UserBadges } from "@/shared/ui/UserBadges";
import type { UserBadge } from "@/types/user-badge";

/** 本人使用实时徽章，其他用户展示当前接口返回的徽章。 */
export function SessionUserBadges({ userId, badges: otherBadges, height, style }: {
  userId?: string | number | null;
  badges?: readonly UserBadge[] | null;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const isSelf = useAuthStore((state) => Boolean(state.accessToken && state.user && userId != null && String(userId) === String(state.user.id)));
  const ownBadges = useAuthStore((state) => state.user?.badges);
  return <UserBadges badges={isSelf ? ownBadges : otherBadges} height={height} style={style} />;
}
