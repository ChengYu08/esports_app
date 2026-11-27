import type { RoomGiftOrder } from "@/features/gift/gift.api";

function recipientKey(order: RoomGiftOrder) {
  return [...new Set(order.recipients.map(({ userId }) => userId))].sort().join(",");
}

/** 历史接口有聚合记录 ID，按 PC 的三秒时间容差与实时回显逐条核对。 */
export function mergeChannelGiftRecords(remote: readonly RoomGiftOrder[], live: readonly RoomGiftOrder[]) {
  const records = [...remote];
  const matched = new Set<number>();
  for (const order of live) {
    const index = remote.findIndex((item, position) => !matched.has(position) && (
      item.id === order.id || (
        item.sender.userId === order.sender.userId && item.gift.giftId === order.gift.giftId
        && item.quantity === order.quantity && recipientKey(item) === recipientKey(order)
        && Math.abs(item.sentAt - order.sentAt) <= 3000
      )
    ));
    if (index >= 0) {
      matched.add(index);
    } else if (!records.some((item) => item.id === order.id)) {
      records.push(order);
    }
  }
  return records.sort((left, right) => left.sentAt - right.sentAt);
}
