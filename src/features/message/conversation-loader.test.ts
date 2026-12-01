import type { RCIMIWConversation, RCIMIWEngine } from '@rongcloud/react-native-im-wrapper';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getConversationSyncError, loadConversationSnapshot, observeRemoteConversationSync, resetConversationSync } from './conversation-loader';

vi.mock('@/core/logging/logger', () => ({ logger: { warn: vi.fn() } }));

const conversation = { targetId: '42', conversationType: 1, unreadCount: 2 };
const staleConversation = { targetId: '7', conversationType: 1, unreadCount: 0 };

function makeEngine(localConversations: RCIMIWConversation[] = [conversation], remoteConversations?: RCIMIWConversation[]) {
  let conversations = localConversations;
  let synchronized: ((code: number) => void) | undefined;
  return {
    setOnRemoteConversationListSyncedListener: vi.fn<RCIMIWEngine['setOnRemoteConversationListSyncedListener']>((listener) => { synchronized = listener; }),
    getConversationsWithPriority: vi.fn<RCIMIWEngine['getConversationsWithPriority']>(async (_types, _channel, time, count, _priority, callback) => {
      callback?.onSuccess?.(conversations.filter((item) => !time || Number(item.operationTime) < time).slice(0, count));
      return 0;
    }),
    getRemoteConversationList: vi.fn<RCIMIWEngine['getRemoteConversationList']>(async (callback) => {
      conversations = remoteConversations ?? [conversation];
      callback?.onSuccess?.();
      synchronized?.(0);
      return 0;
    }),
    finishSync: (code = 0) => { conversations = remoteConversations ?? [conversation]; synchronized?.(code); },
    setLocal: (list: typeof localConversations) => { conversations = list; },
  };
}

describe('conversation loading', () => {
  afterEach(() => vi.useRealTimers());

  it('waits for database synchronization after the request is accepted', async () => {
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockImplementation(async (callback) => {
      callback?.onSuccess?.();
      return 0;
    });
    const snapshot = loadConversationSnapshot(engine, 1);
    await vi.waitFor(() => expect(engine.getRemoteConversationList).toHaveBeenCalled());
    expect(engine.getConversationsWithPriority).toHaveBeenCalledTimes(1);
    engine.finishSync();
    expect(await snapshot).toEqual([conversation]);
    expect(engine.setOnRemoteConversationListSyncedListener).toHaveBeenCalledTimes(1);
  });

  it('shares a remote sync between concurrent reads', async () => {
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockResolvedValue(0);
    const snapshots = Promise.all([loadConversationSnapshot(engine, 1), loadConversationSnapshot(engine, 1)]);
    await vi.waitFor(() => expect(engine.getRemoteConversationList).toHaveBeenCalled());
    engine.finishSync();
    expect(await snapshots).toEqual([[conversation], [conversation]]);
    expect(engine.getRemoteConversationList).toHaveBeenCalledTimes(1);
  });

  it('reports synchronization failures even after the request was accepted', async () => {
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockResolvedValue(0);
    const snapshot = loadConversationSnapshot(engine, 1);
    const assertion = expect(snapshot).rejects.toThrow('33002');
    await vi.waitFor(() => expect(engine.getRemoteConversationList).toHaveBeenCalled());
    engine.finishSync(33002);
    await assertion;
  });

  it('同步超时后保留监听，允许 SDK 稍后完成恢复', async () => {
    vi.useFakeTimers();
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockResolvedValue(0);
    const assertion = expect(loadConversationSnapshot(engine, 1)).rejects.toThrow('超时');
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    expect(engine.setOnRemoteConversationListSyncedListener).toHaveBeenCalledTimes(1);
    engine.finishSync();
    expect(await loadConversationSnapshot(engine, 1)).toEqual([conversation]);
    expect(getConversationSyncError(engine)).toBeNull();
  });
  it('restores remote conversations when the local database is empty', async () => {
    expect(await loadConversationSnapshot(makeEngine([]), 1)).toEqual([conversation]);
  });

  it('syncs the server directory even when local conversations exist', async () => {
    const engine = makeEngine([staleConversation], [staleConversation, conversation]);
    expect(await loadConversationSnapshot(engine, 1)).toEqual([staleConversation, conversation]);
    expect(engine.getRemoteConversationList).toHaveBeenCalledTimes(1);
    expect(engine.getConversationsWithPriority).toHaveBeenCalledTimes(2);
  });

  it('falls back to local conversations when the directory sync fails', async () => {
    const engine = makeEngine([staleConversation], [staleConversation, conversation]);
    engine.getRemoteConversationList.mockResolvedValue(33002);
    await expect(loadConversationSnapshot(engine, 1)).resolves.toEqual([staleConversation]);
    expect(engine.getRemoteConversationList).toHaveBeenCalledTimes(1);
  });

  it('syncs the directory only once per engine when local data exists', async () => {
    const engine = makeEngine([conversation], [conversation]);
    expect(await loadConversationSnapshot(engine, 1)).toEqual([conversation]);
    expect(await loadConversationSnapshot(engine, 1)).toEqual([conversation]);
    expect(engine.getRemoteConversationList).toHaveBeenCalledTimes(1);
  });

  it('切换账号清理同步状态后，会重新同步目录', async () => {
    const engine = makeEngine([], [conversation]);
    await loadConversationSnapshot(engine, 1);
    resetConversationSync(engine);
    engine.setLocal([]);
    await loadConversationSnapshot(engine, 1);
    expect(engine.getRemoteConversationList).toHaveBeenCalledTimes(2);
  });

  it('returns an empty list after both local and remote reads confirm no conversations', async () => {
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockImplementation(async (callback) => {
      callback?.onSuccess?.();
      engine.setOnRemoteConversationListSyncedListener.mock.calls.at(-1)?.[0]?.(0);
      return 0;
    });
    expect(await loadConversationSnapshot(engine, 1)).toEqual([]);
  });

  it('does not treat SDK callback failures as an empty conversation list', async () => {
    const engine = makeEngine();
    engine.getConversationsWithPriority.mockImplementation(async (_types, _channel, _time, _count, _priority, callback) => {
      callback?.onError?.(33001);
      return 0;
    });
    await expect(loadConversationSnapshot(engine, 1)).rejects.toThrow('33001');
  });

  it('does not treat rejected remote requests as an empty conversation list', async () => {
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockResolvedValue(33002);
    await expect(loadConversationSnapshot(engine, 1)).rejects.toThrow('33002');
  });

  it.each(['return', 'callback'])('重装仅补偿一个会话时，33302 从 %s 返回都继续等待旧会话目录', async (source) => {
    const oldConversations = Array.from({ length: 12 }, (_, index) => ({
      targetId: `old-${index}`, conversationType: 1, operationTime: Date.now() - (index + 3) * 86_400_000,
    }));
    const restored = [conversation, ...oldConversations];
    const engine = makeEngine([conversation], restored);
    engine.getRemoteConversationList.mockImplementation(async (callback) => {
      if (source === 'callback') { callback?.onError?.(33302); }
      return source === 'return' ? 33302 : 0;
    });
    let done = false;
    const snapshot = loadConversationSnapshot(engine, 1).then((result) => { done = true; return result; });
    await vi.waitFor(() => expect(engine.getRemoteConversationList).toHaveBeenCalled());
    expect(done).toBe(false);
    engine.finishSync();
    expect(await snapshot).toEqual(restored);
    expect(getConversationSyncError(engine)).toBeNull();
  });

  it('33301 不再伪装成同步成功，本地一个会话也能在下次刷新时恢复全部', async () => {
    const engine = makeEngine([conversation], [conversation, staleConversation]);
    const successfulPull = engine.getRemoteConversationList.getMockImplementation()!;
    engine.getRemoteConversationList.mockResolvedValueOnce(33301).mockImplementation(successfulPull);
    expect(await loadConversationSnapshot(engine, 1)).toEqual([conversation]);
    expect(getConversationSyncError(engine)).toContain('33301');
    expect(await loadConversationSnapshot(engine, 1)).toEqual([conversation, staleConversation]);
    expect(engine.getRemoteConversationList).toHaveBeenCalledTimes(2);
    expect(getConversationSyncError(engine)).toBeNull();
  });

  it.each([33301, 33302])('同步完成监听返回错误 %s 时不能标记目录完整', async (code) => {
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockResolvedValue(0);
    const snapshot = loadConversationSnapshot(engine, 1);
    const assertion = expect(snapshot).rejects.toThrow(String(code));
    await vi.waitFor(() => expect(engine.getRemoteConversationList).toHaveBeenCalled());
    engine.finishSync(code);
    await assertion;
  });

  it('自动同步早于首次读取完成时，直接使用完整目录且不再手动请求', async () => {
    const engine = makeEngine([], [conversation, staleConversation]);
    const onSynced = vi.fn();
    observeRemoteConversationSync(engine, onSynced);
    engine.finishSync();
    expect(await loadConversationSnapshot(engine, 1)).toEqual([conversation, staleConversation]);
    expect(engine.getRemoteConversationList).not.toHaveBeenCalled();
    expect(onSynced).toHaveBeenCalledTimes(1);
  });

  it('自动同步超时先保留一个会话，迟到成功时通知列表重读并恢复旧会话', async () => {
    vi.useFakeTimers();
    const engine = makeEngine([conversation], [conversation, staleConversation]);
    engine.getRemoteConversationList.mockResolvedValue(33302);
    const onSynced = vi.fn();
    observeRemoteConversationSync(engine, onSynced);
    const snapshot = loadConversationSnapshot(engine, 1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await snapshot).toEqual([conversation]);
    expect(getConversationSyncError(engine)).toContain('超时');
    engine.finishSync();
    expect(onSynced).toHaveBeenCalledTimes(1);
    expect(await loadConversationSnapshot(engine, 1)).toEqual([conversation, staleConversation]);
    expect(engine.getRemoteConversationList).toHaveBeenCalledTimes(1);
  });

  it('完整翻页恢复 120 个会话，按 operationTime 翻页且不让旧置顶会话改变游标', async () => {
    const restored = Array.from({ length: 120 }, (_, index) => ({
      targetId: String(index), conversationType: 1, operationTime: 1000 - index, top: index === 119,
      lastMessage: { sentTime: 1 },
    }));
    const engine = makeEngine([conversation], restored);
    expect(await loadConversationSnapshot(engine, 1)).toEqual(restored);
    expect(engine.getConversationsWithPriority.mock.calls.map((call) => call[2])).toEqual([0, 0, 951, 901]);
    expect(engine.getConversationsWithPriority.mock.calls.every((call) => call[4] === false)).toBe(true);
  });

  it('分页游标没有前进时显式失败，避免死循环或伪装为完整列表', async () => {
    const page = Array.from({ length: 50 }, (_, index) => ({ targetId: String(index), operationTime: 1 }));
    const engine = makeEngine();
    engine.getConversationsWithPriority.mockImplementation(async (_types, _channel, _time, _count, _priority, callback) => {
      callback?.onSuccess?.(page);
      return 0;
    });
    await expect(loadConversationSnapshot(engine, 1)).rejects.toThrow('未完成');
    expect(engine.getConversationsWithPriority).toHaveBeenCalledTimes(2);
  });

  it('退出账号时取消等待并移除监听，旧账号迟到回调不影响新账号', async () => {
    const engine = makeEngine([]);
    engine.getRemoteConversationList.mockResolvedValue(0);
    const snapshot = loadConversationSnapshot(engine, 1);
    const assertion = expect(snapshot).rejects.toThrow('取消');
    await vi.waitFor(() => expect(engine.getRemoteConversationList).toHaveBeenCalled());
    const oldListener = engine.setOnRemoteConversationListSyncedListener.mock.calls[0][0];
    resetConversationSync(engine);
    await assertion;
    const onSynced = vi.fn();
    observeRemoteConversationSync(engine, onSynced);
    oldListener?.(0);
    expect(onSynced).not.toHaveBeenCalled();
  });
});
