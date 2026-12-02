import type { RoomGiftOrder, RoomGiftRecipient } from "./gift.api";

function giftValue(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
}

function giftFields(value: unknown): Record<string, unknown> | null {
  value = giftValue(value);
  return value != null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function giftText(value: unknown) {
  return typeof value === "string" ? value : typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
}

function giftUser(value: unknown): RoomGiftRecipient | null {
  const fields = giftFields(value);
  const userId = giftText(fields?.userId);
  if (!userId) {
    return null;
  }
  return { userId, nickname: giftText(fields?.nickname) || "匿名用户", avatar: giftText(fields?.avatarUrl) || undefined };
}

export function parseRoomGiftMessage(message: unknown, chatroomId: string): RoomGiftOrder | null {
  const queue = [message];
  let recognized = false;
  let payload: Record<string, unknown> | undefined;
  for (let index = 0; index < queue.length && index < 20; index += 1) {
    const fields = giftFields(queue[index]);
    if (!fields) {
      continue;
    }
    recognized ||= [fields.identifier, fields.objectName, fields.messageIdentifier, fields.commandName, fields.name, fields.msgType]
      .includes("GIFT_ROOM_INTERACTION");
    if (fields.gift && fields.sender && fields.messageId) {
      payload = fields;
    }
    for (const key of ["fields", "rawData", "msgFields", "data", "content"]) {
      if (fields[key] != null) {
        queue.push(fields[key]);
      }
    }
  }
  if (!recognized || !payload || giftText(payload.roomId) !== chatroomId) {
    return null;
  }
  const id = giftText(payload.messageId);
  const sender = giftUser(payload.sender);
  const item = giftFields(payload.gift);
  const giftId = giftText(item?.giftId);
  const quantity = Number(payload.quantity);
  if (!id || !sender || !giftId || !Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
    return null;
  }
  // Android 原生 SDK 会将嵌套字段转为 JSON 字符串，iOS 则可能保留数组。
  const receivers = giftValue(payload.receivers);
  const recipients = Array.isArray(receivers)
    ? receivers.flatMap((receiver: unknown) => {
      const user = giftUser(giftFields(receiver)?.user);
      return user ? [user] : [];
    })
    : [];
  if (!recipients.length) {
    return null;
  }
  const date = new Date(giftText(payload.sentAt).replace(" ", "T")).getTime();
  const size = item?.animationSize;
  return {
    id, sender, recipients, quantity, sentAt: Number.isFinite(date) ? date : Date.now(),
    gift: {
      giftId, name: giftText(item?.name) || "礼物", price: 0,
      iconUrl: giftText(item?.iconUrl) || giftText(item?.staticResourceUrl) || undefined,
      mobileAnimationUrl: giftText(item?.mobileAnimationUrl) || undefined,
      animationSize: size === "SMALL" || size === "MEDIUM" || size === "LARGE" ? size : undefined,
      roomBubbleEnabled: item?.roomBubbleEnabled === true,
    },
  };
}
