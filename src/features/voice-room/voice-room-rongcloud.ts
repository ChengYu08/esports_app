import { sendRongMessage } from '@/features/message/send-rong-message';
import type { RCIMIWEngine, RCIMIWMessage, RCIMIWTextMessage } from '@rongcloud/react-native-im-wrapper';
import { logger } from '@/core/logging/logger';
import { pickRongImageUrl, type RongSdkMessage } from '@/features/message/chat-message';
import { parseQuickMatchRoomShare, type QuickMatchRoomShareCardData } from '@/features/message/quick-match-room-share-message';
import { parseRoomOrderMessage } from '@/features/message/room-order-message';
import { cacheReceivedRoomGift, clearRoomGiftCache } from '@/features/gift/room-gift-cache';
import { parseRoomGiftMessage } from '@/features/gift/room-gift-message';

import {
  initializeRongCloud,
  isRongCloudConnected,
  getRongCloudEngine,
  subscribeRongChatRoomMessages,
  subscribeRongChatRoomMembers,
  subscribeRongConnectionStatus,
} from '@/features/message/rongcloud-im';

import { appendCachedVoiceChatMessage, clearVoiceChatMessageCache, confirmCachedVoiceChatMessage } from './voice-room-message-cache';

/** 进房不拉本地历史（对齐 PC count:-1）；历史统一走 getChatRoomMessages 云端接口 */
const JOIN_CHATROOM_MESSAGE_COUNT = -1;
/** 云端历史单页上限（融云约束 0 < count ≤ 50） */
const CHATROOM_HISTORY_PAGE_SIZE = 50;
/** SDK 退出回调等待上限，超时交由设备释放流程重试。 */
const CHATROOM_LEAVE_TIMEOUT_MS = 10_000;
/** 已不在聊天室或聊天室不存在，均视为已完成退出。 */
const CHATROOM_ABSENT_CODES = new Set([23406, 23410]);

type RongSdk = typeof import('@rongcloud/react-native-im-wrapper');
type RoomMessage = {
  id: string;
  localId?: string;
  userId?: string;
  nickname?: string;
  avatar?: string;
  text: string;
  imageUrl?: string;
  orderInviteId?: string;
  orderInviteSummary?: string;
  quickMatchShare?: QuickMatchRoomShareCardData;
  sentAt: number;
};

type VoiceChatSender = {
  userId: string;
  nickname?: string;
  headImage?: string;
};

const roomMessageListeners = new Set<(chatroomId: string, message: RoomMessage) => void>();
const roomMemberListeners = new Set<(targetId: string, actions: { userId?: string; actionType?: number }[]) => void>();
let listenersInstalled = false;
const joinedChatroomIds = new Set<string>();
// 融云聊天室成员事件不存离线：屏内无人订阅期间（最小化/首屏未挂载）先缓冲，
// 首个订阅者挂载时冲刷，避免已加入/已离开的成员丢失
const MAX_BUFFERED_MEMBER_ACTIONS = 100;
const bufferedMemberActions = new Map<string, { userId?: string; actionType?: number }[]>();

function loadSdk(): RongSdk | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@rongcloud/react-native-im-wrapper') as RongSdk;
  } catch {
    return null;
  }
}

function installRoomListeners() {
  if (listenersInstalled) return;
  const engine = getRongCloudEngine();
  // 转发链路不依赖 SDK 枚举（normalizeRoomMessage 内部自行 loadSdk），
  // 引擎就绪即可安装；SDK 不可用时成员/连接事件仍需照常转发
  if (!engine) return;
  listenersInstalled = true;
  subscribeRongChatRoomMembers((targetId, actions) => {
    if (joinedChatroomIds.has(targetId) && roomMemberListeners.size === 0) {
      const buffer = bufferedMemberActions.get(targetId) ?? [];
      buffer.push(...actions);
      if (buffer.length > MAX_BUFFERED_MEMBER_ACTIONS) {
        buffer.splice(0, buffer.length - MAX_BUFFERED_MEMBER_ACTIONS);
      }
      bufferedMemberActions.set(targetId, buffer);
      return;
    }
    roomMemberListeners.forEach((listener) => listener(targetId, actions));
  });
  subscribeRongChatRoomMessages((_targetId, message: RCIMIWMessage) => {
    const gift = parseRoomGiftMessage(message, _targetId);
    if (gift) {
      if (joinedChatroomIds.has(_targetId)) {
        cacheReceivedRoomGift(_targetId, gift);
      }
      return;
    }
    let normalized: RoomMessage | null;
    try {
      normalized = normalizeRoomMessage(message);
    } catch {
      logger.warn('voice_room.invalid_chat_message', { chatroomId: _targetId });
      return;
    }
    if (!normalized) return;
    // 屏幕最小化期间屏内订阅已断开，这里把消息累积到会话级缓存，重进时可恢复
    if (joinedChatroomIds.has(_targetId)) {
      appendCachedVoiceChatMessage(_targetId, { ...normalized, kind: 'chat' });
    }
    roomMessageListeners.forEach((listener) => listener(_targetId, normalized));
  });
}

// PC 端语聊房会发 RC:ImgMsg（融云 ImageMessage，imageUri 在 remote 上），
// 只认 text 会把图片消息整个丢弃，这里按 SDK 枚举识别图片类型
export function normalizeRoomMessage(message: RCIMIWMessage): RoomMessage | null {
  if (!message || typeof message !== 'object') return null;
  const sdk = loadSdk();
  const sdkMessage = message as RCIMIWTextMessage & RongSdkMessage;
  const isImage = sdk != null && sdkMessage.messageType === sdk.RCIMIWMessageType.IMAGE;
  const text = typeof sdkMessage.text === 'string' ? sdkMessage.text : '';
  const quickMatchShare = parseQuickMatchRoomShare(sdkMessage);
  const orderNotice = parseRoomOrderMessage(sdkMessage);
  const orderInviteId = orderNotice?.inviteId;
  // App 端发送的图片会把发送方的 localPath 带进消息体，接收方必须优先 remote；
  // 聊天室不会回显自己发的消息，这里再按 direction 兜底区分本地/远端优先级
  const isMine = sdk != null && message.direction === sdk.RCIMIWMessageDirection.SEND;
  const imageUrl = pickRongImageUrl(sdkMessage, isMine);
  if (!text && !(isImage && imageUrl) && !orderInviteId && !quickMatchShare) {
    return null;
  }
  const messageId = String(message.messageUId || message.messageId || message.sentTime);
  const nickname = message.userInfo?.name;
  if (!nickname) {
    logger.info('voice_room.chat_message_missing_nickname', {
      userId: message.senderUserId,
      messageId,
      text: text.slice(0, 40),
      hasImage: Boolean(isImage && imageUrl),
    });
  }
  return {
    id: messageId,
    userId: message.senderUserId,
    nickname: nickname || quickMatchShare?.buyerNickname,
    avatar: message.userInfo?.portrait || quickMatchShare?.buyerAvatar,
    text: quickMatchShare ? quickMatchShare.content || '快速匹配派单' : orderInviteId ? '代客下单邀请' : text,
    ...(quickMatchShare ? { quickMatchShare } : {}),
    ...(orderInviteId ? { orderInviteId } : {}),
    ...(orderNotice?.summary ? { orderInviteSummary: orderNotice.summary } : {}),
    ...(isImage && imageUrl ? { imageUrl } : {}),
    sentAt: message.sentTime || Date.now(),
  };
}

export async function joinVoiceChatRoom(accessToken: string, chatroomId: string) {
  if (joinedChatroomIds.has(chatroomId)) return loadSdk();
  const connected = isRongCloudConnected() || await initializeRongCloud(accessToken);
  if (!connected) throw new Error('融云连接不可用');
  const engine = getRongCloudEngine();
  if (!engine) throw new Error('融云 SDK 不可用');
  installRoomListeners();
  const sdk = loadSdk();
  const code = await new Promise<number>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (error) {
        reject(error);
      } else {
        resolve(0);
      }
    };
    const timer = setTimeout(() => finish(new Error('加入语聊房超时，请检查网络后重试')), 15_000);
    Promise.resolve().then(() => engine.joinChatRoom(chatroomId, JOIN_CHATROOM_MESSAGE_COUNT, false, {
      onChatRoomJoined: (result) => finish(result === 0 ? undefined : new Error(`加入语聊房失败（${result}）`)),
    })).then((result) => {
      if (result !== 0) {
        finish(new Error(`加入语聊房失败（${result}）`));
      }
    }).catch((error: unknown) => finish(error instanceof Error ? error : new Error('加入语聊房失败')));
  });
  if (code !== 0) throw new Error(`加入语聊房失败（${code}）`);
  joinedChatroomIds.add(chatroomId);
  return sdk;
}

class ChatRoomLeaveError extends Error {}

export async function leaveVoiceChatRoom(chatroomId: string, options?: { retryOnFailure?: () => boolean }) {
  const engine = getRongCloudEngine();
  // A kicked user may already be absent on the server; always discard the
  // local joined marker so a later permitted join actually reaches the SDK.
  joinedChatroomIds.delete(chatroomId);
  bufferedMemberActions.delete(chatroomId);
  // 真正退房才清消息缓存；最小化只卸载屏组件、不退房，记录保留供重进恢复
  clearVoiceChatMessageCache(chatroomId);
  clearRoomGiftCache(chatroomId);
  if (!engine) {
    return;
  }
  // Promise 返回0只表示调用已受理；实际退出必须等待 onChatRoomLeft。
  const leaveOnce = () => new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('退出语聊房超时，请稍后重试')), CHATROOM_LEAVE_TIMEOUT_MS);
    function finish(error?: unknown) {
      clearTimeout(timeout);
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    }
    function complete(code: number) {
      if (code === 0 || CHATROOM_ABSENT_CODES.has(code)) {
        finish();
      } else {
        finish(new ChatRoomLeaveError(`退出语聊房失败（${code}）`));
      }
    }
    engine.leaveChatRoom(chatroomId, { onChatRoomLeft: complete }).then((code) => {
      if (code !== 0) {
        complete(code);
      }
    }).catch(finish);
  });
  try {
    await leaveOnce();
  } catch (error) {
    // 只重试明确的失败回执；超时后的旧请求仍可能生效，不能安全地再发一次。
    if (!(error instanceof ChatRoomLeaveError) || !options?.retryOnFailure?.()) {
      throw error;
    }
    logger.warn('voice_room.chatroom_leave_retry', { chatroomId, error: String(error) });
    await leaveOnce();
  }
}

export async function getVoiceChatHistory(chatroomId: string) {
  const engine = getRongCloudEngine();
  const sdk = loadSdk();
  if (!engine || !sdk || !isRongCloudConnected()) {
    logger.warn('voice_room.history_skipped', {
      chatroomId,
      hasEngine: Boolean(engine),
      hasSdk: Boolean(sdk),
      connected: isRongCloudConnected(),
    });
    return [];
  }
  return fetchVoiceChatHistory(engine, chatroomId, sdk.RCIMIWTimeOrder.BEFORE);
}

/** 频道公屏用原始消息时间分页，避免过滤后的空页截断历史。 */
export async function getVoiceChatHistoryPage(chatroomId: string, timestamp: number) {
  const engine = getRongCloudEngine();
  const sdk = loadSdk();
  if (!engine || !sdk || !isRongCloudConnected()) {
    throw new Error('聊天室连接未就绪，请稍后重试');
  }
  return fetchVoiceChatHistoryPage(engine, chatroomId, sdk.RCIMIWTimeOrder.BEFORE, timestamp, 20);
}

/** 限时读取 SDK 历史；引擎参数也允许离线回归验证原生回调缺失。 */
export async function fetchVoiceChatHistory(
  engine: Pick<RCIMIWEngine, 'getChatRoomMessages'>,
  chatroomId: string,
  timeOrder: Parameters<RCIMIWEngine['getChatRoomMessages']>[2],
) {
  const page = await fetchVoiceChatHistoryPage(engine, chatroomId, timeOrder, 0, CHATROOM_HISTORY_PAGE_SIZE);
  return page.messages;
}

export function fetchVoiceChatHistoryPage(
  engine: Pick<RCIMIWEngine, 'getChatRoomMessages'>,
  chatroomId: string,
  timeOrder: Parameters<RCIMIWEngine['getChatRoomMessages']>[2],
  timestamp: number,
  count: number,
) {
  logger.info('voice_room.history_fetch_start', { chatroomId, count });
  type Page = { messages: RoomMessage[]; nextTimestamp: number | null };
  return new Promise<Page>((resolve, reject) => {
    let settled = false;
    const finish = (result: Page | Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error('聊天室历史消息加载超时，请稍后重试')), 15_000);
    Promise.resolve().then(() => engine.getChatRoomMessages(
      chatroomId,
      timestamp,
      timeOrder,
      count,
      {
        onSuccess: (messages) => {
          const rawCount = messages?.length ?? 0;
          const times = (messages || []).map((message) => Number(message?.sentTime))
            .filter((time) => Number.isFinite(time) && time > 0);
          const oldestTime = times.length ? Math.min(...times) : null;
          const mapped = (messages || [])
            .map((message) => {
              try { return normalizeRoomMessage(message); } catch { return null; }
            })
            .filter((message): message is RoomMessage => Boolean(message))
            .sort((left, right) => left.sentAt - right.sentAt);
          logger.info('voice_room.history_fetch_success', {
            chatroomId,
            rawCount,
            mappedCount: mapped.length,
          });
          const nextTimestamp = rawCount >= count && oldestTime !== null && (timestamp === 0 || oldestTime < timestamp)
            ? oldestTime : null;
          finish({ messages: mapped, nextTimestamp });
        },
        onError: (code) => {
          logger.warn('voice_room.history_fetch_error', { chatroomId, code });
          finish(new Error(`聊天室历史消息拉取失败（${code}）`));
        },
      },
    )).then((code) => {
      if (code !== 0) {
        logger.warn('voice_room.history_fetch_invoke_failed', { chatroomId, code });
        finish(new Error(`聊天室历史消息拉取失败（${code}）`));
      }
    }).catch((error: unknown) => {
      logger.warn('voice_room.history_fetch_exception', {
        chatroomId,
        message: error instanceof Error ? error.message : String(error),
      });
      finish(error instanceof Error ? error : new Error('聊天室历史消息拉取失败'));
    });
  });
}

/** SDK 返回 0 仅代表调用成功，正式消息 ID 必须等发送回执后才能获得。 */
export async function sendVoiceChatRoomMessage(
  engine: Pick<RCIMIWEngine, 'sendMessage'>,
  message: RCIMIWMessage,
  localId?: string,
  errorTitle = '发送消息失败',
) {
  const sent = await sendRongMessage(engine, message, errorTitle);
  const chatroomId = message.targetId;
  if (localId && chatroomId) {
    const id = String(sent.messageUId || sent.messageId || sent.sentTime);
    const confirmed = confirmCachedVoiceChatMessage(chatroomId, localId, {
      id,
      sentAt: sent.sentTime,
    });
    if (confirmed) {
      roomMessageListeners.forEach((listener) => listener(chatroomId, { ...confirmed, localId }));
    }
  }
  return sent;
}

export async function sendVoiceChatMessage(
  chatroomId: string,
  text: string,
  sender?: VoiceChatSender,
  localId?: string,
) {
  const engine = getRongCloudEngine();
  const sdk = loadSdk();
  if (!engine || !sdk) throw new Error('融云 SDK 不可用');
  const message = await engine.createTextMessage(sdk.RCIMIWConversationType.CHATROOM, chatroomId, '', text);
  if (sender) {
    message.userInfo = {
      userId: sender.userId,
      name: sender.nickname || `用户${sender.userId}`,
      portrait: sender.headImage || '',
    };
  }
  return sendVoiceChatRoomMessage(engine, message, localId);
}

/**
 * 融云私有存储的媒体 URL 直接访问会 401，图片必须先上传自家 OSS、
 * 把公网地址预置到消息 remote 后用 sendMessage 直发——自带远端地址的
 * 媒体消息不经融云文件服务托管（官方文档支持该用法），接收方与 PC 端
 * 拿到的都是可直接显示的公网 URL。
 */
export async function sendVoiceChatImageMessage(
  engine: Pick<RCIMIWEngine, 'createImageMessage' | 'sendMessage'>,
  conversationType: number,
  targetId: string,
  imagePath: string,
  imageUrl: string,
  sender?: VoiceChatSender,
  localId?: string,
) {
  const message = await engine.createImageMessage(conversationType, targetId, '', imagePath);
  if (sender) {
    message.userInfo = {
      userId: sender.userId,
      name: sender.nickname || `用户${sender.userId}`,
      portrait: sender.headImage || '',
    };
  }
  message.remote = imageUrl;
  return sendVoiceChatRoomMessage(engine, message, localId, '发送图片失败');
}

export async function sendVoiceChatImage(
  chatroomId: string,
  imagePath: string,
  imageUrl: string,
  sender?: VoiceChatSender,
  localId?: string,
) {
  const engine = getRongCloudEngine();
  const sdk = loadSdk();
  if (!engine || !sdk) throw new Error('融云 SDK 不可用');
  return sendVoiceChatImageMessage(engine, sdk.RCIMIWConversationType.CHATROOM, chatroomId, imagePath, imageUrl, sender, localId);
}

export function subscribeVoiceChatMessages(listener: (chatroomId: string, message: RoomMessage) => void) {
  roomMessageListeners.add(listener);
  return () => roomMessageListeners.delete(listener);
}

export function subscribeVoiceChatMembers(listener: (targetId: string, actions: { userId?: string; actionType?: number }[]) => void) {
  if (roomMemberListeners.size === 0) {
    bufferedMemberActions.forEach((actions, targetId) => listener(targetId, actions));
    bufferedMemberActions.clear();
  }
  roomMemberListeners.add(listener);
  return () => roomMemberListeners.delete(listener);
}

export function subscribeVoiceChatConnection(listener: (connected: boolean) => void) {
  return subscribeRongConnectionStatus((signal) => listener(signal === 'connected'));
}

