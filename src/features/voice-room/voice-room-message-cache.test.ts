import { afterEach, expect, it } from 'vitest';
import { appendCachedVoiceChatMessage, clearVoiceChatMessageCache, getCachedVoiceChatMessages, setCachedVoiceChatMessages } from './voice-room-message-cache';

afterEach(() => {
  clearVoiceChatMessageCache('room-a');
  clearVoiceChatMessageCache('room-b');
});

it('最小化期间合并同一邀请，并保留其他房间和普通消息', () => {
  const message = (id: string, orderInviteId?: string) => ({ id, orderInviteId, text: id, sentAt: 1 });
  setCachedVoiceChatMessages('room-a', [message('old', '1'), message('text'), message('other', '2')]);
  setCachedVoiceChatMessages('room-b', [message('separate', '1')]);
  appendCachedVoiceChatMessage('room-a', message('new', '1'));
  expect(getCachedVoiceChatMessages('room-a').map((item) => item.id)).toEqual(['text', 'other', 'new']);
  expect(getCachedVoiceChatMessages('room-b').map((item) => item.id)).toEqual(['separate']);
});
