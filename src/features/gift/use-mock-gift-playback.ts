import { useCallback, useEffect, useRef, useState } from "react";

import { enqueueMockGiftPlayback, takeNextMockGiftPlayback, useGiftMockStore, type MockGiftMessage } from "./gift.mock";

type PlaybackContext = { userId?: string; conversationId: string };

export function useMockGiftPlayback({
  userId,
  conversationId,
  canPlay,
}: PlaybackContext & { canPlay: boolean }) {
  const latestVisibility = useRef<(PlaybackContext & { ids: string[] }) | null>(null);
  const [current, setCurrent] = useState<(PlaybackContext & { gift: MockGiftMessage }) | null>(null);
  const playingGift = current?.userId === userId && current?.conversationId === conversationId ? current.gift : null;
  const hasPending = useGiftMockStore((state) => Boolean(
    userId && state.accounts[userId]?.pendingGiftPlaybackByPeer[conversationId]?.length,
  ));

  const play = useCallback((gift: MockGiftMessage) => setCurrent({ userId, conversationId, gift }), [userId, conversationId]);
  const playingGiftId = playingGift?.id;
  const finish = useCallback(() => setCurrent((value) => value?.gift.id === playingGiftId ? null : value), [playingGiftId]);

  const updateViewableGifts = useCallback((ids: string[]) => {
    latestVisibility.current = { userId, conversationId, ids };
    if (canPlay && userId) {
      // 可见回调内立刻登记，防止同一帧划出后丢失首次可见事件。
      enqueueMockGiftPlayback(userId, conversationId, ids);
    }
  }, [canPlay, conversationId, userId]);

  useEffect(() => {
    const visible = latestVisibility.current;
    // 页面重新可见时，列表可能沿用上一次的可见行，不会再派发可见事件。
    if (canPlay && userId && visible?.userId === userId && visible.conversationId === conversationId) {
      enqueueMockGiftPlayback(userId, conversationId, visible.ids);
    }
  }, [canPlay, conversationId, userId]);

  useEffect(() => {
    if (!canPlay || !userId || playingGift || !hasPending) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      const gift = takeNextMockGiftPlayback(userId, conversationId);
      if (gift) {
        play(gift);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [canPlay, conversationId, hasPending, play, playingGift, userId]);

  return { playingGift, play, finish, updateViewableGifts };
}
