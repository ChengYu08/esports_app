import { fetchClubJoinState } from "@/features/mine/api/club-join.api";
import { useClubJoinRefresh } from "@/features/mine/hooks/use-club-join-refresh";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { StyleSheet, Text } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

export const clubJoinStateKey = (token: string | null) =>
  ["club-join", "state", token] as const;

export function JoinClubEntry() {
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const query = useQuery({
    queryKey: clubJoinStateKey(token),
    queryFn: () => fetchClubJoinState(token as string),
    enabled: Boolean(token && user?.id && !user.clubInfo?.id),
  });
  useClubJoinRefresh(query.refetch);

  if (!token || !user || user.clubInfo?.id) {
    return null;
  }
  const label =
    query.data?.status === "PENDING"
        ? "申请待审核"
        : query.data?.status === "REJECTED"
          ? "申请被拒绝"
          : "加入俱乐部";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push("/join-club")}
      style={[styles.button, query.data?.status === "PENDING" && styles.pendingButton, query.data?.status === "REJECTED" && styles.rejectedButton]}
    >
      <Text style={[styles.text, query.data?.status === "PENDING" && styles.pendingText, query.data?.status === "REJECTED" && styles.rejectedText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flex: 1,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#FE1F4C",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
  },
  text: { color: "#FE1F4C", fontSize: 14, fontWeight: "500", lineHeight: 22 },
  pendingButton: { backgroundColor: "#FFF7E6", borderColor: "#FFE0A3" },
  pendingText: { color: "#B86E00" },
  rejectedButton: { backgroundColor: "#FFF1F3", borderColor: "#FFC5D0" },
  rejectedText: { color: "#D92048" },
});
