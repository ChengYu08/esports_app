import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

import { subscribeRongChatRoomMessages } from "@/features/message/rongcloud-im";
import type { RoomGiftOrder } from "./gift.api";
import { parseRoomGiftMessage } from "./room-gift-message";
import { appendRoomGiftNotice, type RoomGiftNotice } from "./room-gift-notices";

const EMPTY_ORDERS: RoomGiftOrder[] = [];
const MAX_ORDERS = 80;
const MAX_SEEN = 256;

export function useRoomGifts(roomKey: string, chatroomId: string | undefined, onGift: (order: RoomGiftOrder) => void) {
  const [history, setHistory] = useState<{ key: string; orders: RoomGiftOrder[]; notices: RoomGiftNotice[] }>();
  const seen = useRef({ key: "", ids: new Set<string>() });
  const acceptGift = useCallback((order: RoomGiftOrder) => {
    if (!roomKey) {
      return;
    }
    if (seen.current.key !== roomKey) {
      seen.current = { key: roomKey, ids: new Set() };
    }
    const ids = seen.current.ids;
    if (ids.has(order.id)) {
      return;
    }
    ids.add(order.id);
    if (ids.size > MAX_SEEN) {
      const oldest = ids.values().next().value;
      if (oldest !== undefined) {
        ids.delete(oldest);
      }
    }
    const receivedAt = Date.now();
    setHistory((current) => ({
      key: roomKey,
      orders: [...(current?.key === roomKey ? current.orders : []), order].slice(-MAX_ORDERS),
      notices: appendRoomGiftNotice(current?.key === roomKey ? current.notices ?? [] : [], order, receivedAt),
    }));
    onGift(order);
  }, [onGift, roomKey]);
  const receiveGift = useEffectEvent(acceptGift);

  useEffect(() => {
    if (!roomKey || !chatroomId) {
      return;
    }
    const unsubscribe = subscribeRongChatRoomMessages((targetId, message) => {
      if (targetId !== chatroomId) {
        return;
      }
      const order = parseRoomGiftMessage(message, chatroomId);
      if (order) {
        receiveGift(order);
      }
    });
    return () => { unsubscribe(); };
  }, [chatroomId, roomKey]);

  return {
    orders: history?.key === roomKey ? history.orders : EMPTY_ORDERS,
    notices: history?.key === roomKey ? history.notices ?? EMPTY_ORDERS : EMPTY_ORDERS,
    acceptGift,
  };
}
