import type { RCIMIWConversation, RCIMIWConversationType, RCIMIWEngine } from '@rongcloud/react-native-im-wrapper';

import { logger } from '@/core/logging/logger';

type ConversationEngine = Pick<RCIMIWEngine,
  'getConversationsWithPriority' | 'getRemoteConversationList' | 'setOnRemoteConversationListSyncedListener'
>;

const AUTO_PULL_CONVERSATION_CODE = 33302;
const SYNC_TIMEOUT_MS = 15_000;
const PAGE_SIZE = 50;

type SyncState = {
  synced: boolean;
  error: Error | null;
  onSynced?: () => void;
  pending?: { promise: Promise<void>; finish: (error?: Error) => void };
};

const syncStates = new WeakMap<ConversationEngine, SyncState>();

function syncError(code: number) {
  return new Error(`历史会话恢复失败，请重试（${code}）`);
}

function getSyncState(engine: ConversationEngine): SyncState {
  const existing = syncStates.get(engine);
  if (existing) {
    return existing;
  }
  const state: SyncState = { synced: false, error: null };
  syncStates.set(engine, state);
  // 引擎只有一个此类监听：连接前安装并持续保留，避免漏掉自动同步和超时后迟到的完成通知。
  engine.setOnRemoteConversationListSyncedListener((code) => {
    if (syncStates.get(engine) !== state) {
      return;
    }
    const error = code === 0 ? undefined : syncError(code);
    state.synced = !error;
    state.error = error ?? null;
    const pending = state.pending;
    pending?.finish(error);
    // 主动请求由等待者重读；自动同步或超时后才完成时，通知列表重新读取。
    if (!pending && !error) {
      state.onSynced?.();
    }
  });
  return state;
}

export function observeRemoteConversationSync(engine: ConversationEngine, onSynced: () => void) {
  getSyncState(engine).onSynced = onSynced;
}

export function getConversationSyncError(engine: ConversationEngine): string | null {
  return syncStates.get(engine)?.error?.message ?? null;
}

export function resetConversationSync(engine: ConversationEngine) {
  const state = syncStates.get(engine);
  syncStates.delete(engine);
  state?.pending?.finish(new Error('会话同步已取消'));
  engine.setOnRemoteConversationListSyncedListener();
}

function synchronizeRemoteConversations(engine: ConversationEngine, state: SyncState): Promise<void> {
  if (state.pending) {
    return state.pending.promise;
  }
  let finish!: (error?: Error) => void;
  const promise = new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => finish(new Error('历史会话恢复超时，请重试')), SYNC_TIMEOUT_MS);
    finish = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      state.pending = undefined;
      state.error = error ?? null;
      if (error) {
        logger.warn('RongCloud remote conversation sync failed', { reason: error.message });
        reject(error);
      } else {
        resolve();
      }
    };
  });
  state.pending = { promise, finish };
  // 请求成功仅表示已受理；33302 表示 SDK 自动拉取中，两者都必须等真正的同步完成通知。
  const onRequestError = (code: number) => {
    if (code !== 0 && code !== AUTO_PULL_CONVERSATION_CODE) {
      finish(syncError(code));
    }
  };
  Promise.resolve().then(() => {
    if (syncStates.get(engine) !== state || state.pending?.promise !== promise) {
      return 0;
    }
    return engine.getRemoteConversationList({ onError: onRequestError });
  })
    .then(onRequestError)
    .catch((error: unknown) => finish(error instanceof Error ? error : new Error('历史会话恢复失败，请重试')));
  return promise;
}

function readLocalPage(engine: ConversationEngine, conversationType: RCIMIWConversationType, startTime: number) {
  return new Promise<RCIMIWConversation[]>((resolve, reject) => {
    // 只按时间分页，避免较早的置顶会话挤到首页后使后续游标跳过普通会话。
    Promise.resolve().then(() => engine.getConversationsWithPriority([conversationType], '', startTime, PAGE_SIZE, false, {
      onSuccess: (conversations) => resolve(conversations || []),
      onError: (code) => reject(new Error(`消息列表加载失败（${code}）`)),
    })).then((code) => {
      if (code !== 0) {
        reject(new Error(`消息列表加载失败（${code}）`));
      }
    }).catch(reject);
  });
}

async function readLocalConversations(engine: ConversationEngine, conversationType: RCIMIWConversationType) {
  const conversations = new Map<string, RCIMIWConversation>();
  let startTime = 0;
  while (true) {
    const page = await readLocalPage(engine, conversationType, startTime);
    for (const conversation of page) {
      conversations.set(`${conversation.conversationType}:${conversation.targetId}:${conversation.channelId ?? ''}`, conversation);
    }
    if (page.length < PAGE_SIZE) {
      return [...conversations.values()];
    }
    // 当前原生 SDK 分页以 operationTime 为准，不能用最后消息的发送时间代替。
    const times = page.map((conversation) => Number(conversation.operationTime));
    const nextTime = Math.min(...times);
    if (!Number.isFinite(nextTime) || nextTime <= 0 || (startTime > 0 && nextTime >= startTime)) {
      throw new Error('历史会话列表加载未完成，请重试');
    }
    startTime = nextTime;
  }
}

export async function loadConversationSnapshot(
  engine: ConversationEngine,
  conversationType: RCIMIWConversationType,
): Promise<RCIMIWConversation[]> {
  const state = getSyncState(engine);
  const conversations = await readLocalConversations(engine, conversationType);
  if (syncStates.get(engine) !== state) {
    throw new Error('会话同步已取消');
  }
  // 重装后的一个近期会话不代表目录完整；只有收到成功的同步完成通知才允许复用本地目录。
  if (!state.synced) {
    try {
      await synchronizeRemoteConversations(engine, state);
    } catch (error) {
      if (syncStates.get(engine) !== state) {
        throw error;
      }
      if (conversations.length > 0) {
        // 保留可用会话，错误状态另行交给列表展示；后续刷新仍会重试远端同步。
        return conversations;
      }
      throw error;
    }
  }
  return readLocalConversations(engine, conversationType);
}
