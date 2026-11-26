import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RoomGiftOrder } from "./gift.api";
import { useRoomGifts } from "./use-room-gifts";

const { listeners } = vi.hoisted(() => ({
  listeners: new Set<(target: string, message: unknown) => void>(),
}));
vi.mock("@/features/message/rongcloud-im", () => ({
  subscribeRongChatRoomMessages: (listener: (target: string, message: unknown) => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
let api: ReturnType<typeof useRoomGifts>;
const onGift = vi.fn();

function Harness({ roomKey = "room-a:0", chatroomId = "room-a" }: { roomKey?: string; chatroomId?: string }) {
  const result = useRoomGifts(roomKey, chatroomId, onGift);
  useEffect(() => { api = result; }, [result]);
  return null;
}

function order(id: string): RoomGiftOrder {
  return {
    id, sender: { userId: "52", nickname: "小泽" }, recipients: [{ userId: "71", nickname: "小菲" }],
    gift: { giftId: "42", name: "玫瑰", price: 50 }, quantity: 1, sentAt: Date.now(),
  };
}

function receive(gift: RoomGiftOrder, roomId = "room-a") {
  const message = {
    identifier: "GIFT_ROOM_INTERACTION",
    fields: {
      messageId: gift.id, roomId, sender: gift.sender,
      receivers: gift.recipients.map((user) => ({ user })), gift: gift.gift,
      quantity: gift.quantity, mergedQuantity: gift.quantity, sentAt: new Date(gift.sentAt).toISOString(),
    },
  };
  listeners.forEach((listener) => listener(roomId, message));
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T12:00:00Z"));
  onGift.mockClear();
  await act(async () => { renderer = create(<Harness />); });
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  listeners.clear();
  vi.useRealTimers();
});

describe("房间礼物订单和公屏提示", () => {
  it.each(["local-first", "im-first"])("%s：接口确认和 IM 回声不重复计数或播放", (delivery) => {
    for (let count = 1; count <= 3; count += 1) {
      vi.advanceTimersByTime(1000);
      const gift = order(`gift-room-${count}`);
      act(() => {
        if (delivery === "local-first") {
          api.acceptGift(gift);
          receive(gift);
        } else {
          receive(gift);
          api.acceptGift(gift);
        }
        receive(gift);
      });
      expect(api.notices).toMatchObject([{ id: "gift-room-1", quantity: count }]);
      expect(api.orders).toHaveLength(count);
      expect(onGift).toHaveBeenCalledTimes(count);
    }
    expect(api.orders.map(({ quantity }) => quantity)).toEqual([1, 1, 1]);
    expect(onGift.mock.calls.map(([gift]) => gift.quantity)).toEqual([1, 1, 1]);
  });

  it("远端房间消息同样合并，其他房间和无效消息不加入计数", () => {
    const first = order("a");
    act(() => {
      receive(first, "room-b");
      listeners.forEach((listener) => listener("room-a", { invalid: true }));
      receive(first);
    });
    vi.advanceTimersByTime(1000);
    act(() => { receive(order("b")); });
    expect(api.notices).toMatchObject([{ id: "a", quantity: 2 }]);
    expect(onGift).toHaveBeenCalledTimes(2);
  });

  it("重复回声不会延长连送窗口", () => {
    const first = order("a");
    act(() => { api.acceptGift(first); });
    vi.advanceTimersByTime(2500);
    act(() => { receive(first); });
    vi.advanceTimersByTime(500);
    act(() => { api.acceptGift(order("b")); });
    expect(api.notices).toMatchObject([{ id: "a", quantity: 1 }, { id: "b", quantity: 1 }]);
  });

  it("切换房间或会话时清空提示并独立去重，离房后停止订阅", async () => {
    act(() => { api.acceptGift(order("a")); });
    await act(async () => { renderer?.update(<Harness roomKey="room-b:0" chatroomId="room-b" />); });
    expect(api.notices).toEqual([]);
    expect(api.orders).toEqual([]);
    act(() => { receive(order("a"), "room-b"); });
    expect(api.notices).toMatchObject([{ id: "a", quantity: 1 }]);
    await act(async () => { renderer?.update(<Harness roomKey="room-b:1" chatroomId="room-b" />); });
    expect(api.notices).toEqual([]);
    act(() => { receive(order("a"), "room-b"); });
    expect(api.notices).toMatchObject([{ id: "a", quantity: 1 }]);
    await act(async () => { renderer?.update(<Harness roomKey="" />); });
    act(() => { api.acceptGift(order("b")); });
    expect(api.notices).toEqual([]);
    expect(listeners.size).toBe(0);
    expect(onGift).toHaveBeenCalledTimes(3);
  });

  it("长按超过八十单后计数不会因原始订单裁剪回退，动效仍逐单触发", () => {
    for (let index = 0; index < 85; index += 1) {
      vi.advanceTimersByTime(1000);
      act(() => { api.acceptGift(order(String(index))); });
    }
    expect(api.orders).toHaveLength(80);
    expect(api.orders[0].id).toBe("5");
    expect(api.notices).toMatchObject([{ id: "0", quantity: 85 }]);
    expect(onGift).toHaveBeenCalledTimes(85);
  });
});
