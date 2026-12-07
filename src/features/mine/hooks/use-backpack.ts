import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@esports/auth";
import { invalidateAvatarFrameRefresh, refreshCurrentAvatarFrame, setCurrentAvatarFrame, setCurrentChatBubble } from "@/features/auth/avatar-frame-sync";

import { changeBackpackWear, fetchBackpackList, saveBadgeWearOrder } from "../api/backpack.api";
import {
  applyBackpackWear,
  buildBadgeWearPlan,
  toBackpackItem,
  type BackpackItem,
  type BadgeWearPlan,
} from "../backpack";

export function backpackListQueryKey(userId?: string | number) {
  return ["backpack-list", userId] as const;
}

/** relogin：未登录（同 PC 端「登录后查看您的道具背包」），需先去登录 */
export type BackpackListStatus = "loading" | "error" | "relogin" | "ready";

/**
 * 背包数据源（同 PC 端 useBackpack）：一次拉取全部分类的生效道具，
 * 分类切换只做客户端过滤；「我的背包」与「道具明细」共用同一份缓存。
 */
export function useBackpackList(): {
  status: BackpackListStatus;
  fetching: boolean;
  items: BackpackItem[];
  error: string;
  reload: () => Promise<BackpackItem[] | undefined>;
} {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const hasAuth = Boolean(token && userId);

  const query = useQuery({
    queryKey: backpackListQueryKey(userId),
    queryFn: async ({ signal }) => {
      const entries = await fetchBackpackList(undefined, token ?? undefined, signal);
      return entries.map(toBackpackItem);
    },
    enabled: hasAuth,
    staleTime: 10_000,
  });

  let status: BackpackListStatus = "loading";
  if (!hasAuth) {
    status = "relogin";
  } else if (query.isError) {
    status = "error";
  } else if (query.isSuccess) {
    status = "ready";
  }

  const refetch = query.refetch;
  const reload = useCallback(async () => {
    const result = await refetch();
    return result.isError ? undefined : result.data;
  }, [refetch]);

  return {
    status,
    fetching: query.isFetching,
    items: query.data ?? [],
    error: query.error instanceof Error ? query.error.message : "背包加载失败",
    reload,
  };
}

/**
 * 佩戴 / 卸下单个道具：先按「同类型互斥、徽章并存」推进本地状态，
 * 成功后与服务端对齐重读背包（同 PC 端 changeItemWear），失败回滚。
 * 提示交由调用方通过 mutate 的逐次回调处理（弹窗内外的提示承载不同）。
 */
export function useBackpackWear() {
  const queryClient = useQueryClient();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const queryKey = backpackListQueryKey(userId);

  return useMutation({
    mutationFn: (params: { id: string; wearing: boolean }) =>
      changeBackpackWear(params.id, params.wearing ? 1 : 2, token ?? undefined),
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<BackpackItem[]>(queryKey);
      if (["AVATAR_FRAME", "BADGE", "CHAT_BUBBLE"].includes(previous?.find((item) => item.id === params.id)?.propType ?? "")) {
        invalidateAvatarFrameRefresh();
      }
      queryClient.setQueryData<BackpackItem[]>(queryKey, (items) => {
        if (!items) {
          return items;
        }
        return applyBackpackWear(items, params.id, params.wearing);
      });
      return { previous };
    },
    onError: (_error, _params, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSuccess: (_result, params, context) => {
      const item = context?.previous?.find((entry) => entry.id === params.id);
      if (!item) {
        refreshCurrentAvatarFrame().catch(() => undefined);
        return;
      }
      if (item.propType === "CHAT_BUBBLE" && token && userId && (params.wearing || item.wearing)) {
        setCurrentChatBubble(token, userId, params.wearing ? { propId: item.propId, coverUrl: item.coverUrl, animationUrl: item.animationUrl, animationType: item.animationType, fontColor: item.fontColor } : null);
      }
      if (item.propType !== "AVATAR_FRAME" || !token || !userId || (!params.wearing && !item.wearing)) {
        return;
      }
      setCurrentAvatarFrame(token, userId, params.wearing ? {
        propId: item.propId,
        coverUrl: item.coverUrl,
        animationUrl: item.animationUrl,
        animationType: item.animationType,
      } : null);
    },
    onSettled: async (_result, _error, params, context) => {
      const item = context?.previous?.find((entry) => entry.id === params.id);
      if ((!item || item.propType === "BADGE" || item.propType === "CHAT_BUBBLE") && token && useAuthStore.getState().accessToken === token && useAuthStore.getState().user?.id === userId) {
        refreshCurrentAvatarFrame().catch(() => undefined);
      }
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export type BadgeWearBatchVariables = {
  /** 当前已佩戴徽章 ID */
  currentIds: string[];
  /** 编辑后的目标佩戴 ID（顺序即展示顺序） */
  targetIds: string[];
};

/**
 * 徽章编辑「完成」：与当前佩戴做差量后，顺序提交卸下、佩戴（同 PC 端逐枚调用 wear），
 * 全部成功才把本地状态推进到目标结果；中途失败时经 onSettled 重读服务端现状。
 */
export function useBadgeWearBatch() {
  const queryClient = useQueryClient();
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const queryKey = backpackListQueryKey(userId);

  return useMutation({
    onMutate: () => { invalidateAvatarFrameRefresh(); },
    mutationFn: async (variables: BadgeWearBatchVariables) => {
      const plan: BadgeWearPlan = buildBadgeWearPlan(variables.currentIds, variables.targetIds);
      for (const id of plan.unwear) {
        await changeBackpackWear(id, 2, token ?? undefined);
      }
      for (const id of plan.wear) {
        await changeBackpackWear(id, 1, token ?? undefined);
      }
      await saveBadgeWearOrder(variables.targetIds, token ?? undefined);
    },
    onSuccess: (_result, variables) => {
      const targetSet = new Set(variables.targetIds);
      queryClient.setQueryData<BackpackItem[]>(queryKey, (items) => {
        if (!items) {
          return items;
        }
        return items.map((item) => {
          if (item.propType !== "BADGE") {
            return item;
          }
          return { ...item, wearing: targetSet.has(item.id), wearSort: targetSet.has(item.id) ? variables.targetIds.indexOf(item.id) + 1 : null };
        });
      });
    },
    onSettled: async () => {
      if (token && useAuthStore.getState().accessToken === token && useAuthStore.getState().user?.id === userId) {
        refreshCurrentAvatarFrame().catch(() => undefined);
      }
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}
