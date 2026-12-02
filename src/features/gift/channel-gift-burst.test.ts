import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { channelGiftContext, createChannelGiftBurst, type ChannelGiftBatchResult, type ChannelGiftClick } from "./channel-gift-burst";

const click: ChannelGiftClick = { token: "token", roomId: "88", roomVersion: "1", source: "ROOM_BAR",
  sender: { userId: "1", nickname: "发送人" }, recipients: [{ userId: "2", nickname: "A" }, { userId: "3", nickname: "B" }],
  gift: { giftId: "rose", name: "玫瑰", price: 5 }, quantity: 10 };

function harness(balance = 10000) {
  let sequence = 0;
  const execute = vi.fn<(batch: ChannelGiftClick) => Promise<ChannelGiftBatchResult>>().mockResolvedValue({ status: "success" });
  const notify = vi.fn();
  const pending = vi.fn();
  const sender = createChannelGiftBurst({
    requestNo: () => `request-${++sequence}`, execute, notify, changed: vi.fn(),
    pendingChanged: (batches) => pending(batches.map(({ requestNo, quantity }) => ({ requestNo, quantity }))),
  });
  sender.configure(channelGiftContext(click), true, balance);
  return { sender, execute, notify, pending };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("持续点击会实时更新待确认数量，每 300ms 封批发送", async () => {
  const { sender, execute, pending } = harness();
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(100);
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(100);
  sender.enqueue(click);
  expect(pending).toHaveBeenLastCalledWith([{ requestNo: "request-1", quantity: 30 }]);
  expect(execute).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(100);
  expect(execute).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ quantity: 30, requestNo: "request-1" }));
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(200);
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(100);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute).toHaveBeenLastCalledWith(expect.objectContaining({ quantity: 20, requestNo: "request-2" }));
  expect(pending).toHaveBeenLastCalledWith([]);
});

it("请求进行中继续点击排队，保持批次快照且不并发扣款", async () => {
  const { sender, execute } = harness();
  let finish!: (result: ChannelGiftBatchResult) => void;
  execute.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  const next = { ...click, quantity: 2 };
  sender.enqueue(next);
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledTimes(1);
  finish({ status: "success" });
  await vi.advanceTimersByTimeAsync(0);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0].quantity).toBe(2);
});

it("长按立即发送并跳过慢请求期间的节拍，不积压订单或重复预留余额", async () => {
  const { sender, execute } = harness(200);
  let finish!: (result: ChannelGiftBatchResult) => void;
  execute.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  sender.enqueue(click, "immediate");
  expect(execute).toHaveBeenCalledOnce();
  sender.enqueue(click, "immediate");
  sender.enqueue(click, "immediate");
  finish({ status: "success" });
  await vi.advanceTimersByTimeAsync(2000);
  expect(execute).toHaveBeenCalledOnce();
  sender.enqueue(click, "immediate");
  expect(execute).toHaveBeenCalledTimes(2);
});

it("点击合批尚未完成时长按跳过本拍，下一拍仍使用同一份余额预算", async () => {
  const { sender, execute, notify } = harness(100);
  sender.enqueue(click);
  sender.enqueue(click, "immediate");
  expect(execute).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ quantity: 10 }));
  sender.enqueue(click, "immediate");
  expect(execute).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenCalledWith("钻石余额不足", true);
});

it("累计超过余额时拒绝新增点击，已接受的批次仍可发送", async () => {
  const { sender, execute, notify } = harness(150);
  sender.enqueue(click);
  sender.enqueue(click);
  expect(notify).toHaveBeenCalledWith("钻石余额不足", true);
  await vi.advanceTimersByTimeAsync(300);
  expect(execute.mock.calls[0][0].quantity).toBe(10);
});

it("余额刷新未返回时继续扣减本地预算，避免慢余额刷新导致连续超送", async () => {
  const { sender, execute } = harness(100);
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledTimes(1);
});

it("超时后的重试沿用原请求号和累计数量，不再追加数量", async () => {
  const { sender, execute, notify } = harness();
  execute.mockResolvedValueOnce({ status: "unknown" });
  sender.enqueue(click);
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  sender.enqueue({ ...click, quantity: 1 });
  expect(notify).toHaveBeenLastCalledWith("请先重试上一批赠送");
  sender.enqueue(click);
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0]).toMatchObject({ requestNo: "request-1", quantity: 20 });
});

it("长按结果未知后单击核对，保留原请求的长按标记", async () => {
  const { sender, execute } = harness();
  execute.mockResolvedValueOnce({ status: "unknown" });
  sender.enqueue(click, "immediate");
  await vi.advanceTimersByTimeAsync(1);
  sender.enqueue(click, "batch");
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0]).toMatchObject({ requestNo: "request-1", mode: "immediate", quantity: 10 });
});

it("关闭面板取消未发送的批次，重新打开不自动发送", async () => {
  const { sender, execute } = harness();
  sender.enqueue(click);
  sender.configure(channelGiftContext(click), false, 10000);
  await vi.advanceTimersByTimeAsync(300);
  sender.configure(channelGiftContext(click), true, 10000);
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).not.toHaveBeenCalled();
});

it("切房版本时取消等待批次，旧请求结果不能影响新房队列", async () => {
  const { sender, execute } = harness();
  let finish!: (result: ChannelGiftBatchResult) => void;
  execute.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  sender.enqueue(click);
  const next = { ...click, roomVersion: "2" };
  sender.configure(channelGiftContext(next), true, 10000);
  sender.enqueue(next);
  finish({ status: "unknown" });
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0]).toMatchObject({ roomVersion: "2", quantity: 10 });
});

it("同一批收礼人顺序变化不拆批，单批数量不能超过9999", async () => {
  const { sender, execute, notify } = harness(1000000);
  sender.enqueue({ ...click, quantity: 5000 });
  sender.enqueue({ ...click, recipients: [...click.recipients].reverse(), quantity: 5000 });
  expect(notify).toHaveBeenCalledWith("单批次最多赠送9999个");
  await vi.advanceTimersByTimeAsync(300);
  expect(execute.mock.calls[0][0].quantity).toBe(5000);
});

it("部分失败按实际成功人数扣预算，明确拒绝可释放预留余额", async () => {
  const { sender, execute } = harness(100);
  execute.mockResolvedValueOnce({ status: "success", charged: 50 });
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  execute.mockResolvedValueOnce({ status: "rejected" });
  sender.enqueue({ ...click, quantity: 5 });
  await vi.advanceTimersByTimeAsync(300);
  sender.enqueue({ ...click, quantity: 5 });
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledTimes(3);
});

it("部分成功但有人离房时保留成功金额并取消后续待发批次", async () => {
  const { sender, execute, pending } = harness();
  let finish!: (result: ChannelGiftBatchResult) => void;
  execute.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  sender.enqueue(click);
  await vi.advanceTimersByTimeAsync(300);
  finish({ status: "success", charged: 50, stop: true });
  await vi.advanceTimersByTimeAsync(1000);
  expect(execute).toHaveBeenCalledOnce();
  expect(pending).toHaveBeenLastCalledWith([]);
  sender.enqueue({ ...click, recipients: [click.recipients[0]] });
  await vi.advanceTimersByTimeAsync(300);
  expect(execute).toHaveBeenCalledTimes(2);
});
