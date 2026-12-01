import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from "react";

import type { RoomGiftOrder } from "./gift.api";
import { getCachedRoomGifts, subscribeRoomGiftHistory, subscribeRoomGiftPlayback } from "./room-gift-cache";

export function useRoomGifts(roomKey: string, chatroomId: string | undefined, onGift: (order: RoomGiftOrder) => void) {
  const subscribe = useCallback((listener: () => void) => subscribeRoomGiftHistory(roomKey, chatroomId, listener), [roomKey, chatroomId]);
  const getSnapshot = useCallback(() => getCachedRoomGifts(chatroomId, roomKey), [chatroomId, roomKey]);
  const history = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const receiveGift = useEffectEvent(onGift);

  useEffect(() => {
    return subscribeRoomGiftPlayback(roomKey, chatroomId, (order) => receiveGift(order));
  }, [chatroomId, roomKey]);

  return history;
}
