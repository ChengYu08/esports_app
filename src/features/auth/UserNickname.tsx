import { useEffect } from "react";
import { Text, type TextProps } from "react-native";
import { useAuthStore } from "@esports/auth";
import { useUserProfileStore } from "./user-profile-store";

const pendingByToken = new Map<string, Set<string>>();
const visibleIds = new Map<string, number>();
let refreshTimer: ReturnType<typeof setInterval> | undefined;

function subscribeNickname(id: string) {
  visibleIds.set(id, (visibleIds.get(id) ?? 0) + 1);
  if (!refreshTimer) {
    refreshTimer = setInterval(() => {
      const token = useAuthStore.getState().accessToken;
      if (token) {
        useUserProfileStore.getState().hydrateProfiles([...visibleIds.keys()], token);
      }
    }, 60_000);
  }
  return () => {
    const count = visibleIds.get(id) ?? 0;
    if (count <= 1) {
      visibleIds.delete(id);
    } else {
      visibleIds.set(id, count - 1);
    }
    if (visibleIds.size === 0 && refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = undefined;
    }
  };
}

function queueNicknameProfile(id: string, token: string) {
  const pending = pendingByToken.get(token);
  if (pending) {
    pending.add(id);
    return;
  }
  const ids = new Set([id]);
  pendingByToken.set(token, ids);
  setTimeout(() => {
    pendingByToken.delete(token);
    if (useAuthStore.getState().accessToken === token) {
      useUserProfileStore.getState().hydrateProfiles([...ids], token);
    }
  }, 0);
}

/** 昵称特效统一从用户资料读取，不改变原有字号和截断规则。 */
export function UserNickname({ userId, effectCode, style, children, ...props }: TextProps & { userId?: string | number | null; effectCode?: string | null }) {
  const id = userId == null ? "" : String(userId);
  const token = useAuthStore((state) => state.accessToken);
  const effect = useUserProfileStore((state) => state.byId[id]?.nicknameEffectCode);
  useEffect(() => {
    if (token && /^\d+$/.test(id)) {
      queueNicknameProfile(id, token);
      return subscribeNickname(id);
    }
  }, [id, token]);
  const decorated = (effectCode === undefined ? effect : effectCode) === "brand-red-sweep";
  if (!decorated || typeof children !== "string") {
    return <Text {...props} style={[style, decorated && { color: "#FF1893", fontWeight: "600" }]}>{children}</Text>;
  }
  const characters = Array.from(children);
  return <Text {...props} style={[style, { fontWeight: "600" }]}>{characters.map((character, index) => {
    const ratio = characters.length > 1 ? index / (characters.length - 1) : 0.5;
    const green = Math.round(24 + (106 - 24) * ratio);
    const blue = Math.round(147 * (1 - ratio));
    return <Text key={index} style={{ color: `rgb(255, ${green}, ${blue})` }}>{character}</Text>;
  })}</Text>;
}
