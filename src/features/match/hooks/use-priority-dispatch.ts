import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { fetchMemberPrivileges } from "@/features/mine/api/member.api";

export function usePriorityDispatch(active: boolean) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const query = useQuery({
    queryKey: ["member-privileges", userId],
    queryFn: ({ signal }) => fetchMemberPrivileges(token!, signal),
    enabled: Boolean(active && token && userId),
    staleTime: 0,
    retry: 1,
  });
  return Boolean(active && token && userId && query.data?.some(
    (item) => item.privilegeCode === "PRIORITY_QUEUE" && item.enabled,
  ));
}
