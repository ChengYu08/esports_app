import { useCallback, useEffect, useRef, useState } from "react";

import type { ManagedGiftMessage } from "@/features/message/message-state";
import { messageStore, useMessageStore } from "@/features/message/message-store";
import { MAX_GIFT_QUANTITY } from "./gift.api";

type PlaybackScope = { userId?: string; conversationId: string };

type QueuedGift = { gift: ManagedGiftMessage; round: number; count: number };
type GiftQueue = PlaybackScope & { entries: QueuedGift[] };

export function usePrivateGiftPlayback({ userId, conversationId, canPlay }: PlaybackScope & { canPlay: boolean }) {
  const [queue, setQueue] = useState<GiftQueue | null>(null);
  const visible = useRef<(PlaybackScope & { ids: ReadonlySet<string> }) | null>(null);
  const pending = useMessageStore((state) => state.pendingReceivedGifts);
  const sameConversation = queue?.userId === userId && queue?.conversationId === conversationId;
  const currentEntry = canPlay && sameConversation ? queue?.entries[0] : undefined;
  const playingGift = currentEntry?.gift;
  const playbackId = currentEntry ? JSON.stringify([currentEntry.gift.id, currentEntry.round]) : undefined;
  if (queue && !sameConversation) {
    setQueue(null);
  }

  const enqueue = useCallback((added: ManagedGiftMessage[]) => {
    setQueue((previous) => {
      const waiting = previous?.userId === userId && previous?.conversationId === conversationId ? previous.entries : [];
      const next = added.map((gift) => ({
        gift,
        round: 0,
        count: !gift.isMine && Number.isSafeInteger(gift.quantity) && gift.quantity > 0
          ? Math.min(gift.quantity, MAX_GIFT_QUANTITY) : 1,
      }));
      return { userId, conversationId, entries: [...waiting, ...next] };
    });
  }, [conversationId, userId]);
  const play = useCallback((gift: ManagedGiftMessage) => enqueue([gift]), [enqueue]);
  const advance = useCallback((skipOrder: boolean) => {
    if (!currentEntry) {
      return;
    }
    setQueue((current) => {
      if (current?.entries[0] !== currentEntry) {
        return current;
      }
      const remaining = current.entries.slice(1);
      // 同一笔订单保留一条队列记录，结束一轮后再启动下一份。
      const nextRound = currentEntry.round + 1;
      return { ...current, entries: !skipOrder && nextRound < currentEntry.count
        ? [{ ...currentEntry, round: nextRound }, ...remaining] : remaining };
    });
  }, [currentEntry]);
  const finish = useCallback(() => advance(false), [advance]);
  const skip = useCallback(() => advance(true), [advance]);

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

  return { playingGift, playbackId, play, finish, skip, updateViewableGifts };
}
