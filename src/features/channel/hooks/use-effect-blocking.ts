import { useAuthStore } from "@esports/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { showOverlayToast } from "@/shared/ui/app-toast";
import { fetchEffectBlocking, setEffectBlocking, setEffectBlockingItem, type EffectBlockItem } from "../api/effect-blocking.api";

type Change = { item: EffectBlockItem | "all"; value: boolean; token: string; userId: string };

export function useEffectBlocking(active: boolean) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const client = useQueryClient();
  const busy = useRef(false);
  const key = ["channel-effect-blocking", userId, token] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchEffectBlocking(token!, signal),
    enabled: Boolean(active && token && userId),
    staleTime: 0,
    retry: 1,
    refetchInterval: () => busy.current ? false : 15_000,
    refetchIntervalInBackground: false,
  });
  const mutation = useMutation({
    mutationFn: async (change: Change) => {
      await client.cancelQueries({ queryKey: ["channel-effect-blocking", change.userId, change.token] });
      if (change.item === "all") {
        await setEffectBlocking(change.token, !change.value);
        return fetchEffectBlocking(change.token);
      }
      return setEffectBlockingItem(change.token, change.item, change.value);
    },
    onSuccess: (settings, change) => {
      if (useAuthStore.getState().accessToken === change.token && useAuthStore.getState().user?.id === change.userId) {
        client.setQueryData(["channel-effect-blocking", change.userId, change.token], settings);
        client.invalidateQueries({ queryKey: ["member-privileges", change.userId] });
      }
    },
    onError: (error, change) => {
      if (useAuthStore.getState().accessToken === change.token && useAuthStore.getState().user?.id === change.userId) {
        showOverlayToast(error instanceof Error ? error.message : "特效屏蔽设置保存失败");
        client.invalidateQueries({ queryKey: ["channel-effect-blocking", change.userId, change.token] });
      }
    },
    onSettled: () => { busy.current = false; },
  });
  function change(item: Change["item"], value: boolean) {
    if (busy.current || !token || !userId || !query.data || query.isFetching) {
      return;
    }
    if (!query.data.eligible) {
      showOverlayToast("当前会员等级暂未开通特效屏蔽权益");
      return;
    }
    busy.current = true;
    mutation.mutate({ item, value, token, userId });
  }
  return { settings: query.data, loading: query.isFetching || mutation.isPending, error: query.isError, retry: query.refetch, change };
}
