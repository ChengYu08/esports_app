import type { GiftOrderSource, RoomGiftRecipient, ShopGift } from "./gift.api";

export type ChannelGiftClick = {
  token: string;
  sender: RoomGiftRecipient;
  roomId: string;
  roomVersion: string;
  source: GiftOrderSource;
  recipients: RoomGiftRecipient[];
  gift: ShopGift;
  quantity: number;
};
export type ChannelGiftBatch = ChannelGiftClick & {
  mode: "batch" | "immediate";
  requestNo: string;
  identity: string;
  quantityPerClick: number;
  sentAt: number;
  retrying?: boolean;
};
export type ChannelGiftBatchResult = {
  status: "success" | "rejected" | "unknown";
  charged?: number;
  balance?: number;
  stop?: boolean;
};

export function channelGiftContext(click: Pick<ChannelGiftClick, "token" | "sender" | "roomId" | "roomVersion">) {
  return JSON.stringify([click.token, click.sender.userId, click.roomId, click.roomVersion]);
}

function identity(click: ChannelGiftClick) {
  return JSON.stringify([channelGiftContext(click), click.source, click.gift.giftId, click.quantity,
    [...new Set(click.recipients.map(({ userId }) => userId))].sort()]);
}

function cost(batch: ChannelGiftClick) {
  return batch.gift.price * batch.quantity * batch.recipients.length;
}

/** 连续点击每 300ms 封批，保持串行扣款、余额预留与幂等重试。 */
export function createChannelGiftBurst(options: {
  requestNo: () => string;
  execute: (batch: ChannelGiftBatch) => Promise<ChannelGiftBatchResult>;
  notify: (message: string, recharge?: boolean) => void;
  changed: (pending: boolean) => void;
  pendingChanged?: (batches: readonly ChannelGiftBatch[]) => void;
}) {
  let context = "";
  let active = false;
  let epoch = 0;
  let available: number | undefined;
  let observedBalance: number | undefined;
  let collecting: ChannelGiftBatch | undefined;
  let retry: ChannelGiftBatch | undefined;
  let current: ChannelGiftBatch | undefined;
  let queue: ChannelGiftBatch[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  let published = "";
  function changed() {
    options.changed(Boolean(collecting || current || queue.length));
    if (!options.pendingChanged) {
      return;
    }
    const batches = [current, ...queue, collecting].filter((batch): batch is ChannelGiftBatch => Boolean(batch && !batch.retrying));
    const key = batches.map(({ requestNo, quantity }) => `${requestNo}:${quantity}`).join(",");
    if (published !== key) {
      published = key;
      options.pendingChanged(batches);
    }
  }
  function refund(batch: ChannelGiftBatch) {
    if (available !== undefined) {
      available += cost(batch);
    }
  }
  function clearTimer() {
    clearTimeout(timer);
    timer = undefined;
  }
  function cancelUnsent() {
    clearTimer();
    for (const batch of [...queue, ...(collecting ? [collecting] : [])]) {
      if (batch.retrying) {
        retry = batch;
      } else {
        refund(batch);
      }
    }
    collecting = undefined;
    queue = [];
  }

  async function pump() {
    if (!active || current || retry || !queue.length) {
      changed();
      return;
    }
    const batch = queue.shift()!;
    current = batch;
    const requestEpoch = epoch;
    changed();
    let result: ChannelGiftBatchResult;
    try {
      result = await options.execute(batch);
    } catch {
      result = { status: "unknown" };
    }
    if (requestEpoch !== epoch) {
      return;
    }
    current = undefined;
    if (result.status === "unknown") {
      retry = { ...batch, retrying: true };
      cancelUnsent();
      options.notify("暂未确认送礼结果，请再次点击相同礼物、数量和收礼人核对上一批赠送");
    } else {
      if (result.balance !== undefined) {
        available = result.balance - queue.reduce((sum, item) => sum + cost(item), 0) - (collecting ? cost(collecting) : 0);
      } else if (available !== undefined) {
        available += cost(batch) - (result.status === "success" ? result.charged ?? cost(batch) : 0);
      }
      if (result.status === "rejected" || result.stop) {
        cancelUnsent();
      }
    }
    changed();
    pump();
  }

  function seal() {
    clearTimer();
    if (collecting) {
      queue.push(collecting);
      collecting = undefined;
    }
    pump();
  }

  return {
    configure(nextContext: string, enabled: boolean, balance: number | undefined) {
      if (context !== nextContext) {
        epoch += 1;
        clearTimer();
        collecting = retry = current = undefined;
        queue = [];
        context = nextContext;
        available = balance;
        observedBalance = balance;
      } else if (balance !== observedBalance) {
        observedBalance = balance;
        if (!collecting && !current && !queue.length && !retry) {
          available = balance;
        }
      }
      active = enabled;
      if (!active) {
        cancelUnsent();
      }
      changed();
    },
    enqueue(click: ChannelGiftClick, mode: "batch" | "immediate" = "batch") {
      // 长按节拍立即发送；上一笔未完成时跳过本拍，避免松手后补发积压订单。
      if (mode === "immediate" && (collecting || current || queue.length)) {
        return;
      }
      if (!active || channelGiftContext(click) !== context || !click.recipients.length || click.recipients.length > 100
        || click.recipients.some(({ userId }) => userId === click.sender.userId)
        || !Number.isInteger(click.quantity) || click.quantity < 1 || click.quantity > 9999 || !Number.isSafeInteger(cost(click))) {
        return;
      }
      const key = identity(click);
      if (retry) {
        if (retry.identity !== key) {
          options.notify("请先重试上一批赠送");
          return;
        }
        collecting = retry;
        retry = undefined;
      } else if (collecting?.retrying) {
        if (collecting.identity !== key) {
          options.notify("请先重试上一批赠送");
          return;
        }
      } else {
        if (available === undefined) {
          options.notify("钻石余额暂不可用，请刷新后重试");
          return;
        }
        if (cost(click) > available) {
          options.notify("钻石余额不足", true);
          return;
        }
        if (collecting?.identity === key && collecting.quantity + click.quantity > 9999) {
          options.notify("单批次最多赠送9999个");
          return;
        }
        if (collecting && collecting.identity !== key) {
          seal();
        }
        available -= cost(click);
        if (collecting) {
          collecting.quantity += click.quantity;
          collecting.sentAt = Date.now();
        } else {
          collecting = { ...click, mode, gift: { ...click.gift }, sender: { ...click.sender },
            recipients: click.recipients.map((person) => ({ ...person })),
            requestNo: options.requestNo(), identity: key, quantityPerClick: click.quantity, sentAt: Date.now() };
        }
      }
      if (mode === "immediate") {
        seal();
      } else {
        if (timer === undefined) {
          timer = setTimeout(seal, 300);
        }
        changed();
      }
    },
    isCurrent(batch: ChannelGiftBatch) {
      return channelGiftContext(batch) === context;
    },
    hasUnsent() {
      return Boolean(collecting || queue.length);
    },
    dispose() {
      epoch += 1;
      context = "";
      active = false;
      clearTimer();
      collecting = retry = current = undefined;
      queue = [];
      if (published) {
        published = "";
        options.pendingChanged?.([]);
      }
    },
  };
}
