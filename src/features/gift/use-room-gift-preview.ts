import { useCallback, useState, type RefObject } from "react";
import type { View } from "react-native";

import { measureGiftPoint, type RoomGiftPlaybackEntry } from "./components/RoomGiftPlayback";
import type { RoomGiftOrder } from "./gift.api";

const EMPTY_ENTRIES: RoomGiftPlaybackEntry[] = [];
const EMPTY_IDS: ReadonlySet<string> = new Set();
const MAX_PREVIEWED_IDS = 256;

/** 请求发起时的飞行反馈与成功公屏、SVGA 队列分开，避免先展示尚未成功的订单。 */
export function useRoomGiftPreview(roomKey: string, originRef: RefObject<View | null>) {
  const [history, setHistory] = useState<{ key: string; entries: RoomGiftPlaybackEntry[]; ids: ReadonlySet<string> }>();
  if (history && history.key !== roomKey) {
    setHistory(undefined);
  }
  const finish = useCallback((id: string) => {
    setHistory((current) => current?.key === roomKey
      ? { ...current, entries: current.entries.filter(({ order }) => order.id !== id) } : current);
  }, [roomKey]);
  const markStarted = useCallback((id: string) => {
    setHistory((current) => {
      if (current?.key !== roomKey || current.ids.has(id) || !current.entries.some(({ order }) => order.id === id)) {
        return current;
      }
      const ids = new Set(current.ids).add(id);
      if (ids.size > MAX_PREVIEWED_IDS) {
        const oldest = ids.values().next().value;
        if (oldest !== undefined) {
          ids.delete(oldest);
        }
      }
      return { ...current, ids };
    });
  }, [roomKey]);
  const start = useCallback((order: RoomGiftOrder) => {
    if (!roomKey) {
      return undefined;
    }
    const origin = measureGiftPoint(originRef.current);
    setHistory((previous) => {
      const current = previous?.key === roomKey ? previous : { key: roomKey, entries: [], ids: EMPTY_IDS };
      if (current.ids.has(order.id) || current.entries.some((entry) => entry.order.id === order.id)) {
        return current;
      }
      return { ...current, entries: [...current.entries, { order, origin }] };
    });
    // 只有真正启动过的飞行才去重；布局未就绪的预览取消后，成功订单仍可补播。
    return () => finish(order.id);
  }, [finish, originRef, roomKey]);
  return {
    entries: history?.key === roomKey ? history.entries : EMPTY_ENTRIES,
    ids: history?.key === roomKey ? history.ids : EMPTY_IDS,
    start, finish, markStarted,
  };
}
