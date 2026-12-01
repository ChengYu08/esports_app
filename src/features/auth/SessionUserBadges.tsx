import { useAuthStore } from "@esports/auth";
import type { StyleProp, ViewStyle } from "react-native";

import { UserBadges } from "@/shared/ui/UserBadges";

/** 仅在展示对象为当前登录用户时使用本人实时徽章。 */
export function SessionUserBadges({ userId, height, style }: {
  userId?: string | number | null;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const badges = useAuthStore((state) => {
    if (!state.accessToken || !state.user || userId == null || String(userId) !== String(state.user.id)) {
      return undefined;
    }
    return state.user.badges;
  });
  return <UserBadges badges={badges} height={height} style={style} />;
}
