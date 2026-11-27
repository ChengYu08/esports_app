import { useCallback, useState, type RefObject } from "react";
import type { View } from "react-native";

import { measureGiftPoint, type RoomGiftPlaybackEntry } from "./components/RoomGiftPlayback";
import type { RoomGiftOrder, ShopGift } from "./gift.api";

const EMPTY_ENTRIES: RoomGiftPlaybackEntry[] = [];
const EMPTY_IDS: ReadonlySet<string> = new Set();
const MAX_PREVIEWED_IDS = 256;

function rememberPreviewId(previous: ReadonlySet<string>, id: string) {
  const ids = new Set(previous).add(id);
  if (ids.size > MAX_PREVIEWED_IDS) {
    const oldest = ids.values().next().value;
    if (oldest !== undefined) {
      ids.delete(oldest);
    }
  }
  return ids;
}

/** 请求发起时预览轨迹和特效；公屏与订单仍只接收服务端确认的结果。 */
export function useRoomGiftPreview(roomKey: string, originRef: RefObject<View | null>) {
  const [prepared, setPrepared] = useState<{ key: string; gift: ShopGift }>();
  const [history, setHistory] = useState<{
    key: string; entries: RoomGiftPlaybackEntry[]; ids: ReadonlySet<string>; effectIds: ReadonlySet<string>;
  }>();
  if (history && history.key !== roomKey) {
    setHistory(undefined);
  }
  if (prepared && prepared.key !== roomKey) {
    setPrepared(undefined);
  }
  const prepare = useCallback((gift?: ShopGift) => {
    setPrepared(gift?.mobileAnimationUrl && roomKey ? { key: roomKey, gift } : undefined);
  }, [roomKey]);
  const finish = useCallback((id: string) => {
    setHistory((current) => current?.key === roomKey
      ? { ...current, entries: current.entries.filter(({ order }) => order.id !== id) } : current);
  }, [roomKey]);
  const markStarted = useCallback((id: string) => {
    setHistory((current) => {
      if (current?.key !== roomKey || current.ids.has(id) || !current.entries.some(({ order }) => order.id === id)) {
        return current;
      }
      return { ...current, ids: rememberPreviewId(current.ids, id) };
    });
  }, [roomKey]);
  const markEffectFinished = useCallback((id: string) => {
    setHistory((current) => {
      if (current?.key !== roomKey || current.effectIds.has(id) || !current.entries.some(({ order }) => order.id === id)) {
        return current;
      }
      return { ...current, effectIds: rememberPreviewId(current.effectIds, id) };
    });
  }, [roomKey]);
  const start = useCallback((order: RoomGiftOrder) => {
    if (!roomKey) {
      return undefined;
    }
    const origin = measureGiftPoint(originRef.current);
    setHistory((previous) => {
      const current = previous?.key === roomKey ? previous : { key: roomKey, entries: [], ids: EMPTY_IDS, effectIds: EMPTY_IDS };
      if (current.ids.has(order.id) || current.entries.some((entry) => entry.order.id === order.id)) {
        return current;
      }
      return { ...current, entries: [...current.entries, { order, origin }] };
    });
    // 失败时同时撤掉轨迹和特效；未播放完的部分仍允许成功订单补播。
    return () => finish(order.id);
  }, [finish, originRef, roomKey]);
  return {
    preparedGift: prepared?.key === roomKey ? prepared.gift : undefined,
    entries: history?.key === roomKey ? history.entries : EMPTY_ENTRIES,
    ids: history?.key === roomKey ? history.ids : EMPTY_IDS,
    effectIds: history?.key === roomKey ? history.effectIds : EMPTY_IDS,
    start, finish, markStarted, markEffectFinished, prepare,
  };
}
