import type { RoomGiftOrder } from "./gift.api";

const MAX_NOTICES = 80;

export type RoomGiftNotice = RoomGiftOrder & { lastReceivedAt: number };

/** 与 PC 及送礼记录一致，公屏按成功订单逐笔展示；重复回声由房间会话去重。 */
export function appendRoomGiftNotice(
  notices: readonly RoomGiftNotice[],
  order: RoomGiftOrder,
  receivedAt: number,
): RoomGiftNotice[] {
  return [...notices, { ...order, lastReceivedAt: receivedAt }].slice(-MAX_NOTICES);
}
