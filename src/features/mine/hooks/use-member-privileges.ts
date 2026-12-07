import { useAuthStore } from "@esports/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { showOverlayToast } from "@/shared/ui/app-toast";
import { fetchMemberPrivileges, fetchMemberPrivilegeSettings, saveMemberPrivilege, type MemberPrivilege, type MemberPrivilegeCode } from "../api/member.api";
import { useUserProfileStore } from "@/features/auth/user-profile-store";

export function useMemberPrivileges(visible: boolean) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const client = useQueryClient();
  const key = ["member-privileges", userId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchMemberPrivileges(token!, signal),
    enabled: Boolean(visible && token && userId),
    staleTime: 0,
    retry: 1,
  });
  const services = useQuery({
    queryKey: ["member-service-details", userId],
    queryFn: ({ signal }) => fetchMemberPrivilegeSettings(token!, signal),
    enabled: Boolean(visible && token && userId),
    staleTime: 0,
    retry: 1,
  });
  const mutation = useMutation({
    mutationFn: ({ code, enabled }: { code: MemberPrivilegeCode; enabled: boolean }) => saveMemberPrivilege(token!, code, enabled),
    onMutate: async () => { await client.cancelQueries({ queryKey: key }); },
    onSuccess: (item) => {
      if (useAuthStore.getState().accessToken !== token || useAuthStore.getState().user?.id !== userId) {
        return;
      }
      client.setQueryData<MemberPrivilege[]>(key, (previous) => previous?.map((entry) => entry.privilegeCode === item.privilegeCode ? item : entry));
      if (item.privilegeCode === "WEALTH_INVISIBLE") {
        client.invalidateQueries({ queryKey: ["ranking"], refetchType: "none" });
      }
      if (item.privilegeCode === "NICKNAME_COLOR" && userId != null) {
        const id = String(userId);
        useUserProfileStore.getState().setNicknameEffect(id, item.enabled ? "brand-red-sweep" : null);
      }
    },
    onError: (error) => { showOverlayToast(error instanceof Error ? error.message : "权益设置保存失败"); },
  });
  return { query, services, mutation };
}
