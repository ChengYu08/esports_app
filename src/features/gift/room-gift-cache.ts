import type { RoomGiftOrder } from "./gift.api";
import { appendRoomGiftNotice, type RoomGiftNotice } from "./room-gift-notices";

const MAX_ORDERS = 80;
const MAX_SEEN = 256;

type RoomGiftSnapshot = {
  orders: RoomGiftOrder[];
  notices: RoomGiftNotice[];
  acceptGift: (order: RoomGiftOrder) => void;
};

type RoomGiftSession = {
  roomKey?: string;
  snapshot: RoomGiftSnapshot;
  seen: Set<string>;
  changes: Set<() => void>;
  gifts: Set<(order: RoomGiftOrder) => void>;
};

const EMPTY_SNAPSHOT: RoomGiftSnapshot = { orders: [], notices: [], acceptGift: () => {} };
const sessions = new Map<string, RoomGiftSession>();

function createSession(chatroomId: string, roomKey?: string): RoomGiftSession {
  const session: RoomGiftSession = {
    roomKey, snapshot: EMPTY_SNAPSHOT, seen: new Set(), changes: new Set(), gifts: new Set(),
  };
  session.snapshot = {
    orders: [], notices: [],
    acceptGift: (order) => {
      // 退房或房间实例已更换时，旧页面迟到的送礼回执不能重新写入新会话。
      if (sessions.get(chatroomId) !== session || session.seen.has(order.id)) {
        return;
      }
      session.seen.add(order.id);
      if (session.seen.size > MAX_SEEN) {
        const oldest = session.seen.values().next().value;
        if (oldest !== undefined) {
          session.seen.delete(oldest);
        }
      }
      session.snapshot = {
        orders: [...session.snapshot.orders, order].slice(-MAX_ORDERS),
        notices: appendRoomGiftNotice(session.snapshot.notices, order, Date.now()),
        acceptGift: session.snapshot.acceptGift,
      };
      session.changes.forEach((listener) => listener());
      session.gifts.forEach((listener) => listener(order));
    },
  };
  sessions.set(chatroomId, session);
  return session;
}

export function getCachedRoomGifts(chatroomId: string | undefined, roomKey?: string): RoomGiftSnapshot {
  const session = chatroomId ? sessions.get(chatroomId) : undefined;
  if (!session || roomKey === "" || (roomKey !== undefined && session.roomKey !== roomKey)) {
    return EMPTY_SNAPSHOT;
  }
  return session.snapshot;
}

/** 房间仍加入时由全局消息分发保存，页面最小化不会中断礼物记录。 */
export function cacheReceivedRoomGift(chatroomId: string, order: RoomGiftOrder) {
  if (!chatroomId) {
    return;
  }
  const session = sessions.get(chatroomId) ?? createSession(chatroomId);
  session.snapshot.acceptGift(order);
}

export function subscribeRoomGiftHistory(roomKey: string, chatroomId: string | undefined, listener: () => void) {
  if (!roomKey || !chatroomId) {
    return () => {};
  }
  let session = sessions.get(chatroomId);
  if (session?.roomKey !== undefined && session.roomKey !== roomKey) {
    clearRoomGiftCache(chatroomId);
    session = undefined;
  }
  session ??= createSession(chatroomId, roomKey);
  // 全局分发可能先于页面取得房间版本，首次绑定保留已经收到的礼物。
  session.roomKey = roomKey;
  const changes = session.changes;
  changes.add(listener);
  return () => { changes.delete(listener); };
}

/** 仅通知订阅期间新接收的订单，恢复缓存不会触发旧礼物动画。 */
export function subscribeRoomGiftPlayback(roomKey: string, chatroomId: string | undefined, listener: (order: RoomGiftOrder) => void) {
  const session = chatroomId ? sessions.get(chatroomId) : undefined;
  if (!roomKey || session?.roomKey !== roomKey) {
    return () => {};
  }
  session.gifts.add(listener);
  return () => { session.gifts.delete(listener); };
}

export function clearRoomGiftCache(chatroomId: string) {
  const session = sessions.get(chatroomId);
  sessions.delete(chatroomId);
  session?.changes.forEach((listener) => listener());
}
