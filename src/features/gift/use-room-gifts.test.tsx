import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RoomGiftOrder } from "./gift.api";
import { cacheReceivedRoomGift, clearRoomGiftCache } from "./room-gift-cache";
import { parseRoomGiftMessage } from "./room-gift-message";
import { useRoomGifts } from "./use-room-gifts";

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
  const parsed = parseRoomGiftMessage(message, roomId);
  if (parsed) {
    cacheReceivedRoomGift(roomId, parsed);
  }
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
  clearRoomGiftCache("room-a");
  clearRoomGiftCache("room-b");
  vi.useRealTimers();
});

describe("房间礼物订单和公屏提示", () => {
  it("最小化后从浮窗返回保留送礼记录，不重播历史礼物或重复累计回声", async () => {
    const first = order("before-minimize");
    act(() => { api.acceptGift(first); });
    await act(async () => { renderer?.unmount(); });
    await act(async () => { renderer = create(<Harness />); });

    expect(api.orders).toEqual([first]);
    expect(api.notices).toMatchObject([{ id: first.id, quantity: 1 }]);
    expect(onGift).toHaveBeenCalledTimes(1);
    act(() => { receive(first); });
    expect(api.orders).toEqual([first]);
    expect(onGift).toHaveBeenCalledTimes(1);
  });

  it("最小化期间收到的礼物保留记录，返回后仅新礼物触发动画", async () => {
    act(() => { receive(order("before")); });
    await act(async () => { renderer?.unmount(); });
    vi.advanceTimersByTime(1000);
    receive(order("while-minimized"));
    expect(onGift).toHaveBeenCalledTimes(1);
    await act(async () => { renderer = create(<Harness />); });

    expect(api.orders.map(({ id }) => id)).toEqual(["before", "while-minimized"]);
    expect(api.notices).toMatchObject([{ id: "before", quantity: 1 }, { id: "while-minimized", quantity: 1 }]);
    expect(onGift).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(4000);
    act(() => { receive(order("after-return")); });
    expect(api.notices).toMatchObject([
      { id: "before", quantity: 1 }, { id: "while-minimized", quantity: 1 }, { id: "after-return", quantity: 1 },
    ]);
    expect(onGift).toHaveBeenCalledTimes(2);
  });

  it("页面卸载后的送礼回执仍保存，但真正退房后旧回执不能污染新会话", async () => {
    const accept = api.acceptGift;
    await act(async () => { renderer?.unmount(); });
    accept(order("late-confirmed"));
    await act(async () => { renderer = create(<Harness />); });
    expect(api.orders.map(({ id }) => id)).toEqual(["late-confirmed"]);
    expect(onGift).not.toHaveBeenCalled();

    await act(async () => { renderer?.unmount(); });
    clearRoomGiftCache("room-a");
    await act(async () => { renderer = create(<Harness />); });
    act(() => { accept(order("stale-confirmed")); });
    expect(api.orders).toEqual([]);
    act(() => { api.acceptGift(order("new-session")); });
    expect(api.orders.map(({ id }) => id)).toEqual(["new-session"]);
    expect(onGift).toHaveBeenCalledTimes(1);
  });

  it("入房初期先到达的礼物能恢复，频道房使用独立会话并同样支持浮窗返回", async () => {
    receive(order("early"), "room-b");
    await act(async () => { renderer?.update(<Harness roomKey="channel:room-b:0" chatroomId="room-b" />); });
    expect(api.orders.map(({ id }) => id)).toEqual(["early"]);
    expect(onGift).not.toHaveBeenCalled();
    await act(async () => { renderer?.unmount(); });
    await act(async () => { renderer = create(<Harness roomKey="channel:room-b:0" chatroomId="room-b" />); });
    expect(api.orders.map(({ id }) => id)).toEqual(["early"]);
    expect(onGift).not.toHaveBeenCalled();
  });

  it.each(["local-first", "im-first"])("%s：接口确认和 IM 回声不重复计数或播放", (delivery) => {
    for (let count = 1; count <= 3; count += 1) {
      vi.advanceTimersByTime(1000);
      const gift = { ...order(`gift-room-${count}`), quantity: 5 };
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
      expect(api.notices).toMatchObject(api.orders);
      expect(api.notices).toHaveLength(count);
      expect(api.orders).toHaveLength(count);
      expect(onGift).toHaveBeenCalledTimes(count);
    }
    expect(api.orders.map(({ quantity }) => quantity)).toEqual([5, 5, 5]);
    expect(onGift.mock.calls.map(([gift]) => gift.quantity)).toEqual([5, 5, 5]);
  });

  it("远端房间消息逐笔展示，其他房间和无效消息不混入", () => {
    const first = order("a");
    act(() => {
      receive(first, "room-b");
      expect(parseRoomGiftMessage({ invalid: true }, "room-a")).toBeNull();
      receive(first);
    });
    vi.advanceTimersByTime(1000);
    act(() => { receive(order("b")); });
    expect(api.notices).toMatchObject([{ id: "a", quantity: 1 }, { id: "b", quantity: 1 }]);
    expect(onGift).toHaveBeenCalledTimes(2);
  });

  it("重复回声只去重同一笔订单，不影响随后新订单独立展示", () => {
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
    act(() => { receive(order("after-hidden"), "room-b"); });
    expect(api.orders).toEqual([]);
    expect(onGift).toHaveBeenCalledTimes(3);
  });

  it("超过八十单后公屏与记录保留相同的最新订单，浮窗返回不重复播放或恢复旧回声", async () => {
    for (let index = 0; index < 85; index += 1) {
      vi.advanceTimersByTime(1000);
      act(() => { api.acceptGift(order(String(index))); });
    }
    expect(api.orders).toHaveLength(80);
    expect(api.orders[0].id).toBe("5");
    expect(api.notices).toHaveLength(80);
    expect(api.notices).toMatchObject(api.orders);
    expect(onGift).toHaveBeenCalledTimes(85);
    await act(async () => { renderer?.unmount(); });
    await act(async () => { renderer = create(<Harness />); });
    act(() => { receive(order("0")); });
    expect(api.orders).toHaveLength(80);
    expect(api.notices).toHaveLength(80);
    expect(api.notices).toMatchObject(api.orders);
    expect(onGift).toHaveBeenCalledTimes(85);
  });
});
