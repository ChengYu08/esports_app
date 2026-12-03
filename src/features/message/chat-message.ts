import type { GiftAnimationSize } from "../gift/gift.api";
import type { AfterSaleCardPayload } from "../order/after-sale-card";
import { AFTER_SALE_CARD_TITLE } from "../order/after-sale-card";
import {
  CHANNEL_RECEPTION_CALL_COMMAND,
  CHANNEL_RECEPTION_MESSAGE_SUMMARY,
  channelReceptionMessageId,
  parseReceptionCallNotice,
  type ChannelReceptionCallNotice,
} from "../channel/channel-reception-notice";
import { parseRoomOrderMessage } from "./room-order-message";
import { isDispatchAssistantConversationId } from "./system-conversations";
import { parseMarkdownInline } from "./markdown";

export type ChatTextMessage = {
  id: string;
  kind: "text";
  text: string;
  time: string;
  isMine: boolean;
};

export type ChatMarkdownMessage = {
  id: string;
  kind: "markdown";
  text: string;
  time: string;
  isMine: boolean;
  transferOrder?: Pick<OrderNotifyCardMessage, "orderId" | "orderNo">;
};

export type ChatImageMessage = {
  id: string;
  kind: "image";
  imageUrl: string;
  /** 融云缩略图 data URI：尺寸够气泡显示时才用，原图仅在点开预览时使用 */
  thumbnailUri?: string;
  /** 缩略图宽度（像素），用来判断放大到气泡尺寸后会不会发虚 */
  thumbnailWidth?: number;
  /** 融云消息自带的宽高比；气泡首帧按它定尺寸，避免先按 1:1 排版再回弹 */
  imageAspectRatio?: number;
  time: string;
  isMine: boolean;
};

export type RoomInviteMessage = {
  id: string;
  kind: "roomInvite";
  roomId: string;
  roomVersion: string;
  time: string;
  isMine: boolean;
};

export type ChannelInviteMessage = {
  id: string;
  kind: "channelInvite";
  clubId: string;
  roomId: string;
  time: string;
  isMine: boolean;
};

export type RoomOrderInviteMessage = {
  id: string;
  kind: "roomOrderInvite";
  inviteId: string;
  time: string;
  isMine: boolean;
};

export type AfterSaleCardMessage = {
  id: string;
  kind: "afterSale";
  title: string;
  payload: Partial<AfterSaleCardPayload>;
  time: string;
  isMine: boolean;
};

export type OrderNotifyCardMessage = {
  id: string;
  kind: "orderNotify";
  title: string;
  /** 说明段落（考核取消等卡片在标题下方展示的整段说明） */
  desc?: string;
  /** 详情块表头（考核取消卡片：游戏名称-考核模式） */
  cardTitle?: string;
  orderId?: string;
  orderNo?: string;
  gameName?: string;
  /** 游戏图标（考核取消卡片「游戏」行展示） */
  gameIconUrl?: string;
  /** 等级名称（考核取消卡片展示） */
  levelName?: string;
  /** 考核人数（考核取消卡片「考核人数」行展示） */
  examPersonCount?: number;
  serviceDesc?: string;
  numDesc?: string;
  totalPriceDesc?: string;
  payMethodDesc?: string;
  discountAmountDesc?: string;
  createTime?: string;
  transferNotifyType?: string;
  transferId?: string;
  buyerUserId?: string;
  buyerNickname?: string;
  buyerHeadImage?: string;
  transferStatusLabel?: string;
  transferApplicantName?: string;
  transferReason?: string;
  time: string;
  isMine: boolean;
};

export const CS_INVITE_CARD_TITLE = "接待邀请";

export type CsInviteCardMessage = {
  id: string;
  kind: "csInvite";
  roomId: string;
  clubId: string;
  roomVersion: string;
  playerUserId?: string;
  playerName?: string;
  /** Unix seconds，与后端 CustomerServiceInviteCommand.expireAt 一致 */
  expireAt?: number;
  rongChatroomId?: string;
  rtcChannelName?: string;
  time: string;
  isMine: boolean;
};

export type ChannelReceptionCallMessage = {
  id: string;
  kind: "channelReceptionCall";
  notice: ChannelReceptionCallNotice;
  time: string;
  isMine: boolean;
};

export type GiftChatMessage = {
  id: string;
  kind: "gift";
  senderName: string;
  receiverName: string;
  giftName: string;
  iconUrl?: string;
  mobileAnimationUrl?: string;
  animationSize?: GiftAnimationSize;
  quantity: number;
  time: string;
  isMine: boolean;
};

export type ChatMessage =
  | ChatTextMessage
  | ChatMarkdownMessage
  | ChatImageMessage
  | RoomInviteMessage
  | ChannelInviteMessage
  | RoomOrderInviteMessage
  | AfterSaleCardMessage
  | OrderNotifyCardMessage
  | CsInviteCardMessage
  | ChannelReceptionCallMessage
  | GiftChatMessage;

export function messagePreview(message: ChatMessage): string {
  switch (message.kind) {
    case "image":
      return "[图片]";
    case "roomInvite":
      return "[语聊房邀请]";
    case "channelInvite":
      return "[频道大厅邀请]";
    case "roomOrderInvite":
      return "[代客下单邀请]";
    case "afterSale":
    case "orderNotify":
      return message.title;
    case "csInvite":
      return "[接待邀请]";
    case "channelReceptionCall":
      return CHANNEL_RECEPTION_MESSAGE_SUMMARY;
    case "gift":
      return "[礼物]";
    case "markdown":
      // 正文与摘要共用行内解析，审核通知中的加粗、下划线标签不应出现在预览中。
      return parseMarkdownInline(message.text).map((inline) => inline.text).join("")
        .replace(/[*_~`#>]+/g, "").trim() || "[通知]";
    case "text":
      return message.text;
  }
}

/**
 * 从原始消息数组中取 sentTime 最新的一条，映射成列表预览 + 时间。
 * 会话壳（目录同步恢复、无 lastMessage）用它从云端补拉的最后一条消息生成真实预览，
 * 避免列表误显"新消息"。最新一条不可映射时返回 null。
 */
export function latestMessagePreview(
  messages: RongSdkMessage[],
  enums: { image: number; send: number },
): { preview: string; time: string } | null {
  const newest = [...messages].sort((left, right) => (right.sentTime || 0) - (left.sentTime || 0))[0];
  if (!newest) return null;
  const mapped = mapRongMessage(newest, enums);
  if (!mapped) return null;
  return { preview: messagePreview(mapped), time: mapped.time };
}

export type RongSdkMessage = {
  messageType?: number;
  messageUId?: string;
  messageId?: number;
  sentTime?: number;
  senderUserId?: string;
  direction?: number;
  text?: string;
  content?: string;
  local?: string;
  remote?: string;
  mediaUrl?: string;
  thumWidth?: number;
  thumHeight?: number;
  thumbnailBase64String?: string;
  identifier?: string;
  messageIdentifier?: string;
  objectName?: string;
  rawData?: string;
  name?: string;
  data?: string | Record<string, unknown>;
  fields?: Record<string, string | Record<string, unknown>>;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function parsePayload(value: unknown, preserveTransferIds = false): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      // 完整匹配 JSON 字符串，避免把说明文字中出现的 ID 误当作字段。
      const json = preserveTransferIds ? value.replace(
        /("(?:[^"\\]|\\.)*")(?:(\s*:\s*)(\d{16,})(?=\s*[,}]))?/g,
        (token, key, separator, digits) => digits && (key === '"orderId"' || key === '"transferId"')
          ? `${key}${separator}"${digits}"` : token,
      ) : value;
      return asRecord(JSON.parse(json));
    } catch {
      return {};
    }
  }
  return asRecord(value);
}

function mergeCustomPayload(fields: Record<string, unknown>, payload: Record<string, unknown>) {
  const metadata = new Set(["name", "data", "identifier", "messageIdentifier"]);
  const businessFields = Object.fromEntries(Object.entries(fields).filter(([key]) => !metadata.has(key)));
  return { ...businessFields, ...payload };
}

function giftText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() || undefined : undefined;
}

function transferIdentifier(value: unknown) {
  // 融云可能直出 Java Long。未加引号且超出 JS 安全整数时，改用同一消息中的订单号定位。
  return typeof value === "number" && !Number.isSafeInteger(value) ? undefined : optionalText(value);
}

/** 融云给的是裸 base64，拼成 data URI 供图片组件直接渲染；空值表示该消息没有缩略图 */
function toThumbnailUri(base64?: string): string | undefined {
  if (!base64) {
    return undefined;
  }
  return base64.startsWith("data:") ? base64 : `data:image/jpeg;base64,${base64}`;
}

export function parseRoomInviteLink(text: string): { roomId: string; roomVersion: string } | null {
  const match = text.trim().match(/^https?:\/\/[^/]+\/chat\?type=chat-room&id=(\d+)&v=(\d+)$/);
  if (!match) return null;
  return { roomId: match[1], roomVersion: match[2] };
}

/**
 * 频道大厅邀请链接（对齐 PC 端 parseRoomInviteLink 的 CHANNEL 分支与 buildChannelRoomInviteLink 生成格式）：
 * 仅整条消息为链接才转卡片，域名不校验（[^/]+，测试/正式多域名互认），
 * tab 与 roomId 各出现一次、允许两种参数顺序、不接受额外参数与 hash（正则以 $ 收口）。
 */
export function parseChannelInviteLink(text: string): { clubId: string; roomId: string } | null {
  const match = text.trim().match(/^https?:\/\/[^/]+\/clubs\/(\d+)\/?\?(?:tab=channel&roomId=(\d+)|roomId=(\d+)&tab=channel)$/);
  if (!match) return null;
  return { clubId: match[1], roomId: match[2] ?? match[3] };
}

/**
 * 融云 App 端发出的图片消息会把发送方的 localPath 序列化进消息体（RC:ImgMsg 的
 * localPath 字段），接收方拿到的 local 是对方设备上的文件路径、本机并不存在；
 * 只有自己发出的消息 local 才指向本机文件。因此接收方向必须优先远端 URL。
 */
export function pickRongImageUrl(message: RongSdkMessage, isMine: boolean): string {
  const { local, remote, mediaUrl } = message;
  if (isMine) return local || remote || mediaUrl || "";
  return remote || mediaUrl || local || "";
}

export function mapRongMessage(message: RongSdkMessage, enums: { image: number; send: number }): ChatMessage | null {
  const id = message.messageUId || String(message.messageId || `${message.sentTime}-${message.senderUserId}`);
  const time = message.sentTime
    ? new Date(message.sentTime).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : "";
  const isMine = message.direction === enums.send;

  if (message.messageType === enums.image) {
    const imageUrl = pickRongImageUrl(message, isMine);
    if (!imageUrl) {
      return null;
    }
    // 缩略图宽高必定与原图同比，可直接当作气泡宽高比；缺失时交给 onLoad 兜底
    const hasThumbSize = !!message.thumWidth && !!message.thumHeight
      && message.thumWidth > 0 && message.thumHeight > 0;
    return {
      id,
      kind: "image",
      imageUrl,
      thumbnailUri: toThumbnailUri(message.thumbnailBase64String),
      thumbnailWidth: hasThumbSize ? message.thumWidth : undefined,
      imageAspectRatio: hasThumbSize ? message.thumWidth! / message.thumHeight! : undefined,
      time,
      isMine,
    };
  }

  // Older native sessions return unregistered custom messages as rawData.
  const fields = { ...parsePayload(message.rawData), ...asRecord(message.fields) };
  // Server-persisted RC:CustomMsg uses fields.name + fields.data. Native
  // messages use identifier/messageIdentifier, so accept both SDK shapes.
  const customIdentifier = String(
    message.identifier
      || message.messageIdentifier
      || message.objectName
      || message.name
      || fields.identifier
      || fields.name
      || "",
  );
  // Commands are transient signals, not persisted chat content.
  if (customIdentifier === "RC:CmdMsg") return null;
  const customName = customIdentifier === "RC:CustomMsg" ? String(message.name || fields.name || "") : customIdentifier;
  const customPayload = parsePayload(message.data ?? fields.data, customName === "ORDER_NOTIFY" || customName === "TEXT_NOTIFY_MSG");

  if (customName === "GIFT_IM_MESSAGE") {
    const payload = mergeCustomPayload(fields, customPayload);
    const quantity = typeof payload.quantity === "number" ? payload.quantity : Number(giftText(payload.quantity));
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
      return null;
    }
    const size = payload.animationSize;
    return {
      id: giftText(payload.messageId) || id,
      kind: "gift",
      senderName: giftText(parsePayload(payload.sender).nickname) || "匿名用户",
      receiverName: giftText(parsePayload(payload.receiver).nickname) || "匿名用户",
      giftName: giftText(payload.giftName) || "礼物",
      iconUrl: giftText(payload.iconUrl) || giftText(payload.staticResourceUrl) || undefined,
      mobileAnimationUrl: giftText(payload.mobileAnimationUrl) || undefined,
      animationSize: size === "SMALL" || size === "MEDIUM" || size === "LARGE" ? size : undefined,
      quantity,
      time,
      isMine,
    };
  }

  const roomOrder = parseRoomOrderMessage(message);
  if (roomOrder) {
    return { id, kind: "roomOrderInvite", inviteId: roomOrder.inviteId, time, isMine };
  }
  if (customName === "ROOM_ORDER_INVITE" || customPayload.commandName === "ROOM_ORDER_INVITE") {
    return null;
  }

  if (customName === "PZAfterSaleApply") {
    const payload = mergeCustomPayload(fields, customPayload) as Partial<AfterSaleCardPayload>;
    return { id, kind: "afterSale", title: AFTER_SALE_CARD_TITLE, payload, time, isMine };
  }

  if (customName === "ORDER_NOTIFY") {
    const payload = mergeCustomPayload(fields, customPayload);
    const transfer = { ...parsePayload(payload.extra, true), ...payload };
    const transferNotifyType = optionalText(transfer.transferNotifyType);
    return {
      id,
      kind: "orderNotify",
      title: `${Number(payload.surchargeAmount || 0) > 0 ? "【加价单】" : ""}${String(payload.title || "订单状态通知")}`,
      desc: payload.desc == null ? undefined : String(payload.desc),
      cardTitle: payload.cardTitle == null ? undefined : String(payload.cardTitle),
      orderId: transferNotifyType ? transferIdentifier(transfer.orderId) : optionalText(transfer.orderId),
      orderNo: optionalText(transfer.orderNo),
      gameName: payload.gameName == null ? undefined : String(payload.gameName),
      gameIconUrl: payload.gameIconUrl == null ? undefined : String(payload.gameIconUrl),
      levelName: payload.levelName == null ? undefined : String(payload.levelName),
      examPersonCount: payload.examPersonCount == null ? undefined : Number(payload.examPersonCount),
      serviceDesc: payload.serviceDesc == null ? undefined : String(payload.serviceDesc),
      numDesc: payload.numDesc == null ? undefined : String(payload.numDesc),
      totalPriceDesc: payload.totalPriceDesc == null ? undefined : String(payload.totalPriceDesc),
      ...(payload.payMethodDesc ? { payMethodDesc: String(payload.payMethodDesc) } : {}),
      ...(payload.discountAmountDesc ? { discountAmountDesc: String(payload.discountAmountDesc) } : {}),
      createTime: payload.createTime == null ? undefined : String(payload.createTime),
      ...(transferNotifyType ? {
        transferNotifyType,
        transferId: transferIdentifier(transfer.transferId),
        buyerUserId: optionalText(transfer.buyerUserId),
        buyerNickname: optionalText(transfer.buyerNickname),
        buyerHeadImage: optionalText(transfer.buyerHeadImage),
        transferStatusLabel: optionalText(transfer.transferStatusLabel),
        transferApplicantName: optionalText(transfer.transferApplicantName),
        transferReason: optionalText(transfer.transferReason),
      } : {}),
      time,
      isMine,
    };
  }

  if (customName === "dispatchInvite") {
    const payload = mergeCustomPayload(fields, customPayload);
    const roomId = payload.roomId == null ? "" : String(payload.roomId);
    const clubId = payload.clubId == null ? "" : String(payload.clubId);
    const roomVersion = payload.roomVersion == null ? "" : String(payload.roomVersion);
    if (!roomId || !clubId || !roomVersion) return null;
    const expireAt = Number(payload.expireAt);
    return {
      id,
      kind: "csInvite",
      roomId,
      clubId,
      roomVersion,
      playerUserId: payload.playerUserId == null ? undefined : String(payload.playerUserId),
      playerName: payload.playerName == null ? undefined : String(payload.playerName),
      expireAt: Number.isFinite(expireAt) ? expireAt : undefined,
      rongChatroomId: payload.rongChatroomId == null ? undefined : String(payload.rongChatroomId),
      rtcChannelName: payload.rtcChannelName == null ? undefined : String(payload.rtcChannelName),
      time,
      isMine,
    };
  }

  if (customName === CHANNEL_RECEPTION_CALL_COMMAND) {
    if (message.senderUserId && !isDispatchAssistantConversationId(message.senderUserId)) {
      return null;
    }
    const payload = mergeCustomPayload(fields, customPayload);
    const notice = parseReceptionCallNotice(payload);
    if (!notice) {
      return null;
    }
    return {
      id: channelReceptionMessageId(notice.callId),
      kind: "channelReceptionCall",
      notice,
      time,
      isMine: false,
    };
  }

  // The SDK can unwrap RC:CustomMsg.data into fields instead of fields.data.
  const isCustomNotification = customIdentifier === "RC:CustomMsg" || customName === "TEXT_NOTIFY_MSG";
  const notification = isCustomNotification ? mergeCustomPayload(fields, customPayload) : undefined;
  const notificationText = notification?.content;
  const text = message.text || message.content || (typeof notificationText === "string" ? notificationText : undefined);
  // 平台通知等自定义消息与 Web 端一致，按 markdown 渲染（纯文本是 markdown 子集）。
  if (isCustomNotification && text) {
    const extra = { ...parsePayload(notification?.extra, true), ...notification };
    const structuredOrder = extra.transferNotifyType ? { orderId: transferIdentifier(extra.orderId), orderNo: optionalText(extra.orderNo) } : undefined;
    const buyerOrderNo = text.match(/^(?:### 订单服务人员变更\s+您的订单([\w-]+)已成功转给|订单([\w-]+)的本次服务人员更换已撤销)/);
    const orderNo = buyerOrderNo?.[1] ?? buyerOrderNo?.[2];
    const transferOrder = structuredOrder ?? (orderNo ? { orderNo } : undefined);
    return { id, kind: "markdown", text, time, isMine, ...(transferOrder ? { transferOrder } : {}) };
  }
  const roomInvite = text ? parseRoomInviteLink(text) : null;
  if (roomInvite) return { id, kind: "roomInvite", ...roomInvite, time, isMine };
  const channelInvite = text ? parseChannelInviteLink(text) : null;
  if (channelInvite) return { id, kind: "channelInvite", ...channelInvite, time, isMine };
  return text ? { id, kind: "text", text, time, isMine } : null;
}
