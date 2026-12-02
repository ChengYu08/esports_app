import { useCallback, useMemo, useState } from "react";

import type { RoomGiftOrder } from "@/features/gift/gift.api";
import { getChannelGiftFeedback } from "./channel-gift-feedback";

type BubbleState = { scope: string; orders: RoomGiftOrder[]; finished: Set<string> };
const emptyState = (scope: string): BubbleState => ({ scope, orders: [], finished: new Set() });

/** 只接收页面可见期间的新礼物，历史订单恢复不触发滚动回放。 */
export function useChannelGiftBubbles(scopeKey: string, active: boolean) {
  const scope = active ? scopeKey : "";
  const [state, setState] = useState(() => emptyState(scope));
  if (state.scope !== scope) {
    setState(emptyState(scope));
  }

  const receive = useCallback((order: RoomGiftOrder) => {
    if (!scope || order.gift.roomBubbleEnabled === false || !order.recipients.length) {
      return;
    }
    // 本地接收时间仅用于气泡合并，不能修改公屏和订单的服务端时间。
    const received = { ...order, sentAt: Date.now() };
    setState((current) => {
      if (current.scope !== scope || current.orders.some(({ id }) => id === order.id)) {
        return current;
      }
      const orders = [...current.orders, received].slice(-80);
      const ids = new Set(getChannelGiftFeedback(orders).bubbles.map(({ id }) => id));
      return { ...current, orders, finished: new Set([...current.finished].filter((id) => ids.has(id))) };
    });
  }, [scope]);

  const finish = useCallback((id: string) => {
    setState((current) => {
      if (current.scope !== scope || current.finished.has(id)) {
        return current;
      }
      return { ...current, finished: new Set(current.finished).add(id) };
    });
  }, [scope]);

  const bubbles = useMemo(() => state.scope === scope
    ? getChannelGiftFeedback(state.orders).bubbles.filter(({ id }) => !state.finished.has(id))
    : [], [scope, state]);
  return { bubbles, receive, finish };
}
