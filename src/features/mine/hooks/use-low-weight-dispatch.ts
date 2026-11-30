import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@esports/auth";
import { fetchLowWeightDispatchStatus, updateLowWeightDispatchSwitch } from "@/features/mine/api/notification-settings.api";

export function lowWeightDispatchQueryKey(token?: string | null) {
  return ["low-weight-dispatch-status", token] as const;
}

export function useLowWeightDispatchStatus() {
  const token = useAuthStore((state) => state.accessToken);
  return useQuery({
    queryKey: lowWeightDispatchQueryKey(token),
    queryFn: ({ signal }) => fetchLowWeightDispatchStatus(token as string, signal),
    enabled: Boolean(token),
  });
}

export function useUpdateLowWeightDispatch() {
  const token = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => updateLowWeightDispatchSwitch(token as string, enabled),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: lowWeightDispatchQueryKey(token) });
    },
    onSuccess: (_data, enabled) => {
      queryClient.setQueryData(lowWeightDispatchQueryKey(token), enabled ? 1 : 0);
    },
  });
}
