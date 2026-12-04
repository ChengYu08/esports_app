import { useAuthStore } from "@esports/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useIsFocused } from "expo-router";
import { StyleSheet } from "react-native";
import { MotionChoice } from "@/shared/motion/MotionChoice";
import { MotionText } from "@/shared/motion/MotionText";
import { showToast } from "@/shared/ui/app-toast";
import { fetchCircleFollowState, setCircleFollow } from "./circle.api";

export function CircleFollowButton({ clubId }: { clubId: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const focused = useIsFocused();
  const client = useQueryClient();
  const key = ["circle-follow-state", userId, clubId];
  const state = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchCircleFollowState(clubId, token!, signal),
    enabled: focused && Boolean(token),
    staleTime: 30_000,
  });
  const toggle = useMutation({
    mutationFn: () => setCircleFollow(clubId, !state.data?.followed, token!),
    onSuccess: async (result) => {
      client.setQueryData(key, result);
      await client.invalidateQueries({
        queryKey: ["circle-follow-page", userId],
      });
    },
    onError: (error) =>
      showToast(error instanceof Error ? error.message : "关注失败，请重试"),
  });
  const onPress = () => {
    if (!token) {
      router.push("/login");
      return;
    }
    if (state.isError) {
      state.refetch();
      return;
    }
    toggle.mutate();
  };
  const label = toggle.isPending
    ? "处理中…"
    : token && state.isPending
      ? "加载中…"
      : state.isError
        ? "重试"
        : state.data?.followed ? "已关注" : "+ 关注圈子";
  return (
    <MotionChoice
      selected={Boolean(state.data?.followed)}
      inactiveColor="#23BCA6"
      activeColor="#7A8790"
      accessibilityRole="button"
      accessibilityLabel={state.data?.followed ? "取消关注圈子" : "关注圈子"}
      disabled={toggle.isPending || Boolean(token && state.isPending)}
      onPress={onPress}
      style={styles.button}
    >
      <MotionText motionKey={label} style={styles.label}>{label}</MotionText>
    </MotionChoice>
  );
}
const styles = StyleSheet.create({
  button: {
    alignSelf: "center",
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "#23BCA6",
    marginLeft: 8,
  },
  followed: { backgroundColor: "#7A8790" },
  label: { color: "#FFF", fontSize: 11, fontWeight: "600" },
});
