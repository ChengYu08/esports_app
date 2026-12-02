import { randomUUID } from "expo-crypto";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { channelGiftContext, createChannelGiftBurst, type ChannelGiftBatchResult, type ChannelGiftClick } from "./channel-gift-burst";
import { GiftSendRejectedError, roomGiftMessageId, sendGift, type RoomGiftOrder } from "./gift.api";

type Options = {
  active: boolean;
  context: Pick<ChannelGiftClick, "token" | "sender" | "roomId" | "roomVersion">;
  balance?: number;
  onStart?: (order: RoomGiftOrder) => (() => void) | undefined;
  onSent?: (order: RoomGiftOrder) => void;
  onSingleSent?: () => void;
  onPendingOrders?: (orders: RoomGiftOrder[]) => void;
  onRecipientsLeft?: (userIds: string[]) => void;
  notify: (message: string, recharge?: boolean, giftUnavailable?: boolean) => void;
  refresh: () => Promise<number | undefined>;
  unavailable: (giftId: string) => void;
};

/** 频道点击合批与长按连送共用余额预留和幂等请求，不改变其他场景的发送逻辑。 */
export function useChannelGiftBurst(options: Options) {
  const latest = useRef(options);
  const [pending, setPending] = useState(false);
  const burst = useRef<ReturnType<typeof createChannelGiftBurst> | null>(null);
  useLayoutEffect(() => {
    let mounted = true;
    const controller = createChannelGiftBurst({
      requestNo: randomUUID,
      changed: setPending,
      pendingChanged: (batches) => latest.current.onPendingOrders?.(batches.map((batch) => ({
        id: roomGiftMessageId(batch.requestNo), sender: batch.sender, gift: batch.gift,
        recipients: batch.recipients, quantity: batch.quantity, sentAt: batch.sentAt,
      }))),
      notify: (message, recharge) => latest.current.notify(message, recharge),
      execute: async (batch): Promise<ChannelGiftBatchResult> => {
        const callbacks = latest.current;
        const preview: RoomGiftOrder = {
          id: roomGiftMessageId(batch.requestNo), sender: batch.sender, gift: batch.gift,
          recipients: batch.recipients, quantity: batch.quantity, sentAt: Date.now(),
        };
        const cancelPreview = callbacks.onStart?.(preview);
        try {
          const sent = await sendGift(batch.token, {
            requestNo: batch.requestNo, giftId: batch.gift.giftId, quantity: batch.quantity,
            shopType: "ROOM", source: batch.source, roomId: batch.roomId,
            receiverIds: batch.recipients.map(({ userId }) => userId),
          });
          if (!mounted || channelGiftContext(latest.current.context) !== channelGiftContext(batch)) {
            cancelPreview?.();
            return { status: "success" };
          }
          const recipients = batch.recipients.filter(({ userId }) => sent.has(userId));
          const leftRecipientIds = sent.leftRecipientIds ?? [];
          callbacks.onSent?.({ ...preview, recipients, sentAt: batch.sentAt });
          if (leftRecipientIds.length && latest.current.onRecipientsLeft) {
            latest.current.onRecipientsLeft?.(leftRecipientIds);
          } else if (recipients.length < batch.recipients.length) {
            latest.current.notify(`已成功赠送给${recipients.length}人，${batch.recipients.length - recipients.length}人赠送失败`);
          } else if (batch.mode === "batch" && latest.current.active && !burst.current?.hasUnsent()) {
            // 请求保留原始手势类型，长按松手后的迟到回执也不会收起面板。
            // 已经点击的后续批次先发完，避免收起面板时取消用户已确认的赠送。
            callbacks.onSingleSent?.();
          }
          const balance = await callbacks.refresh().catch(() => undefined);
          return { status: "success", charged: batch.gift.price * batch.quantity * recipients.length, balance, stop: leftRecipientIds.length > 0 };
        } catch (error) {
          cancelPreview?.();
          if (!mounted || channelGiftContext(latest.current.context) !== channelGiftContext(batch)) {
            return { status: "rejected" };
          }
          if (error instanceof GiftSendRejectedError) {
            if (error.leftRecipientIds.length && latest.current.onRecipientsLeft) {
              latest.current.onRecipientsLeft?.(error.leftRecipientIds);
            } else {
              latest.current.notify(error.message, error.insufficientBalance, error.giftUnavailable);
            }
            if (error.giftUnavailable) {
              latest.current.unavailable(batch.gift.giftId);
            }
            const balance = await callbacks.refresh().catch(() => undefined);
            return { status: "rejected", balance };
          }
          return { status: "unknown" };
        }
      },
    });
    burst.current = controller;
    return () => {
      mounted = false;
      controller.dispose();
      burst.current = null;
    };
  }, []);
  const context = channelGiftContext(options.context);
  useLayoutEffect(() => {
    latest.current = options;
    burst.current?.configure(context, options.active, options.balance);
  });
  const enqueue = useCallback((click: ChannelGiftClick, mode: "batch" | "immediate" = "batch") => burst.current?.enqueue(click, mode), []);
  return { enqueue, pending };
}
