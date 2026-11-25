import { useCallback, useEffect, useRef, useState } from "react";

import type { ManagedGiftMessage } from "@/features/message/message-state";
import { messageStore, useMessageStore } from "@/features/message/message-store";

type PlaybackScope = { userId?: string; conversationId: string };

export function usePrivateGiftPlayback({ userId, conversationId, canPlay }: PlaybackScope & { canPlay: boolean }) {
  const [queue, setQueue] = useState<(PlaybackScope & { gifts: ManagedGiftMessage[] }) | null>(null);
  const visible = useRef<(PlaybackScope & { ids: ReadonlySet<string> }) | null>(null);
  const pending = useMessageStore((state) => state.pendingReceivedGifts);
  const gifts = canPlay && queue?.userId === userId && queue?.conversationId === conversationId ? queue.gifts : undefined;
  const playingGift = gifts?.[0];
  if (queue && !gifts) {
    setQueue(null);
  }

  const enqueue = useCallback((added: ManagedGiftMessage[], priority = false) => {
    setQueue((previous) => {
      const waiting = previous?.userId === userId && previous?.conversationId === conversationId ? previous.gifts : [];
      return { userId, conversationId, gifts: priority ? [...added, ...waiting.slice(1)] : [...waiting, ...added] };
    });
  }, [conversationId, userId]);
  const play = useCallback((gift: ManagedGiftMessage) => enqueue([gift], true), [enqueue]);
  const playingGiftId = playingGift?.id;
  const finish = useCallback(() => {
    setQueue((current) => {
      if (current && current.gifts[0]?.id === playingGiftId) {
        return { ...current, gifts: current.gifts.slice(1) };
      }
      return current;
    });
  }, [playingGiftId]);

  const takeVisible = useCallback((ids: ReadonlySet<string>) => {
    if (canPlay && userId && ids.size) {
      const received = messageStore.getState().takeVisibleGifts(conversationId, ids);
      if (received.length) {
        enqueue(received);
      }
    }
  }, [canPlay, conversationId, enqueue, userId]);
  const updateViewableGifts = useCallback((ids: string[]) => {
    const visibleIds = new Set(ids);
    visible.current = { userId, conversationId, ids: visibleIds };
    takeVisible(visibleIds);
  }, [conversationId, takeVisible, userId]);

  useEffect(() => {
    const current = visible.current;
    // 回前台时列表可能沿用上次可见范围，不会重新派发回调。
    if (pending.some(({ peerId }) => peerId === conversationId) && current?.userId === userId && current?.conversationId === conversationId) {
      takeVisible(current.ids);
    }
  }, [conversationId, pending, takeVisible, userId]);

  return { playingGift, play, finish, updateViewableGifts };
}
