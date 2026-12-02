import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import type { ManagedGiftMessage, ManagedMessage } from "@/features/message/message-state";

type GiftHoldsByOrder = Readonly<Record<string, string>>;

export function useSentGiftHolds(userId: string | undefined, peerId: string) {
  const queryClient = useQueryClient();
  const key = JSON.stringify([userId, peerId]);
  const storageKey = `gift.sent-holds:${key}`;
  const { data } = useQuery<GiftHoldsByOrder>({
    queryKey: ["gift", "sent-holds", key],
    enabled: Boolean(userId && peerId),
    networkMode: "always",
    staleTime: Infinity,
    queryFn: async ({ queryKey }) => {
      let saved: GiftHoldsByOrder = {};
      try {
        const raw = await AsyncStorage.getItem(storageKey);
        saved = raw ? JSON.parse(raw) as GiftHoldsByOrder : {};
      } catch {
        // 本地记录不可用时，聊天仍展示各笔已经确认的礼物订单。
      }
      return { ...saved, ...queryClient.getQueryData<GiftHoldsByOrder>(queryKey) };
    },
  });

  const rememberSentGift = useCallback(({ id, holdId }: ManagedGiftMessage) => {
    if (!userId || !peerId || !holdId) {
      return;
    }
    const order = { [id]: holdId };
    queryClient.setQueryData<GiftHoldsByOrder>(["gift", "sent-holds", key], (current) => ({ ...current, ...order }));
    AsyncStorage.mergeItem(storageKey, JSON.stringify(order)).catch(() => undefined);
  }, [key, peerId, queryClient, storageKey, userId]);

  return { giftHoldsByOrder: data, rememberSentGift };
}

// 只合并本机明确属于同一次长按的订单，保留原消息用于融云去重和历史分页。
export function groupSentGiftHolds(messages: ManagedMessage[], giftHoldsByOrder: GiftHoldsByOrder | undefined) {
  const grouped: ManagedMessage[] = [];
  const holds = new Map<string, ManagedGiftMessage>();
  const countedOrders = new Set<string>();
  for (const message of messages) {
    if (message.kind !== "gift" || !message.isMine) {
      grouped.push(message);
      continue;
    }
    const holdId = ("holdId" in message ? message.holdId : undefined) ?? giftHoldsByOrder?.[message.id];
    if (typeof holdId !== "string" || !holdId) {
      grouped.push(message);
      continue;
    }
    if (countedOrders.has(message.id)) {
      continue;
    }
    countedOrders.add(message.id);
    const current = holds.get(holdId);
    if (current) {
      current.quantity += message.quantity;
    } else {
      const item = { ...message, id: `gift-hold-${holdId}` };
      holds.set(holdId, item);
      grouped.push(item);
    }
  }
  return holds.size ? grouped : messages;
}
