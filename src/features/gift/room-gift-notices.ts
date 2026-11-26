import type { RoomGiftOrder } from "./gift.api";

const MERGE_WINDOW_MS = 3000;
const MAX_NOTICES = 80;

export type RoomGiftNotice = RoomGiftOrder & { lastReceivedAt: number };

function recipientKey(order: RoomGiftOrder) {
  return JSON.stringify(order.recipients.map(({ userId }) => userId).sort());
}

/** 仅合并公屏提示，订单及动效仍按每笔成功赠送处理。 */
export function appendRoomGiftNotice(
  notices: readonly RoomGiftNotice[],
  order: RoomGiftOrder,
  receivedAt: number,
): RoomGiftNotice[] {
  const recipients = recipientKey(order);
  for (let index = notices.length - 1; index >= 0; index -= 1) {
    const notice = notices[index];
    // 使用本机接收间隔，避免接口确认和 IM 消息的时间基准不同导致连送断开。
    const elapsed = receivedAt - notice.lastReceivedAt;
    if (elapsed < 0 || elapsed >= MERGE_WINDOW_MS) {
      continue;
    }
    if (notice.sender.userId === order.sender.userId && notice.gift.giftId === order.gift.giftId && recipientKey(notice) === recipients) {
      const next = [...notices];
      // 保留首次出现的 ID 和位置，每笔成功订单只累加一次。
      next[index] = { ...notice, quantity: notice.quantity + order.quantity, lastReceivedAt: receivedAt };
      return next;
    }
  }
  return [...notices, { ...order, lastReceivedAt: receivedAt }].slice(-MAX_NOTICES);
}
