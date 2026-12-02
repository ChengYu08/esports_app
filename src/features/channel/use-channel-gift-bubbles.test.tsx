import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { RoomGiftOrder } from "@/features/gift/gift.api";
import { useChannelGiftBubbles } from "./use-channel-gift-bubbles";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
let current: ReturnType<typeof useChannelGiftBubbles>;
function Harness({ scope = "room:1", active = true }: { scope?: string; active?: boolean }) {
  const state = useChannelGiftBubbles(scope, active);
  useEffect(() => { current = state; }, [state]);
  return null;
}
const order = (id: string, sentAt = 0): RoomGiftOrder => ({
  id, sentAt, sender: { userId: "1", nickname: "赠送者" }, recipients: [{ userId: "2", nickname: "收礼者" }],
  gift: { giftId: "gift", name: "玫瑰", price: 1 }, quantity: 1,
});
beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  await act(async () => { renderer = create(<Harness />); });
});
afterEach(async () => {
  await act(async () => { renderer.unmount(); });
  vi.useRealTimers();
});

it("迟到订单按本机收到时间合并，不改订单时间，不提前过期", async () => {
  const first = order("a", 1000);
  const second = order("b", 50_000);
  await act(async () => { current.receive(first); });
  const id = current.bubbles[0].id;
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); current.receive(second); });
  expect(current.bubbles).toMatchObject([{ id, quantity: 2, sentAt: 10_000 }]);
  expect(first.sentAt).toBe(1000);
  expect(second.sentAt).toBe(50_000);
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(current.bubbles).toHaveLength(1);
  await act(async () => { current.finish(id); });
  expect(current.bubbles).toEqual([]);
});

it("回包或消息重复不重复计数，播完后重渲染不回放", async () => {
  const gift = order("a");
  await act(async () => { current.receive(gift); current.receive(gift); });
  expect(current.bubbles).toMatchObject([{ quantity: 1 }]);
  const id = current.bubbles[0].id;
  await act(async () => { current.finish(id); current.finish(id); current.receive(gift); renderer.update(<Harness />); });
  expect(current.bubbles).toEqual([]);
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); current.receive(order("b")); });
  expect(current.bubbles).toHaveLength(1);
  expect(current.bubbles[0].id).not.toBe(id);
});

it("新订单排在旧气泡之后，播完一条只移除该条", async () => {
  await act(async () => { current.receive(order("a")); });
  const firstId = current.bubbles[0].id;
  for (const id of ["b", "c", "d"]) {
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); current.receive(order(id)); });
  }
  expect(current.bubbles).toHaveLength(4);
  expect(current.bubbles[0].id).toBe(firstId);
  await act(async () => { current.finish(firstId); });
  expect(current.bubbles).toHaveLength(3);
  expect(current.bubbles.some(({ id }) => id === firstId)).toBe(false);
});

it("隐藏或最小化清空气泡，恢复不回放隐藏期间的礼物", async () => {
  await act(async () => { current.receive(order("a")); });
  await act(async () => { renderer.update(<Harness active={false} />); });
  expect(current.bubbles).toEqual([]);
  await act(async () => { current.receive(order("hidden")); });
  await act(async () => { renderer.update(<Harness />); });
  expect(current.bubbles).toEqual([]);
  await act(async () => { current.receive(order("visible")); });
  expect(current.bubbles).toHaveLength(1);
});

it("切房或房间版本变化清空，旧回调不能混入新房间", async () => {
  await act(async () => { current.receive(order("old")); });
  const receiveOld = current.receive;
  const finishOld = current.finish;
  await act(async () => { renderer.update(<Harness scope="room:2" />); });
  await act(async () => { receiveOld(order("late")); finishOld("old"); });
  expect(current.bubbles).toEqual([]);
  await act(async () => { current.receive(order("new")); });
  expect(current.bubbles).toHaveLength(1);
});

it("未开启房间气泡或没有收礼人时不加入播放", async () => {
  const disabled = order("disabled");
  disabled.gift.roomBubbleEnabled = false;
  await act(async () => { current.receive(disabled); current.receive({ ...order("empty"), recipients: [] }); });
  expect(current.bubbles).toEqual([]);
});
