import { describe, expect, it } from 'vitest';
import { createVoiceRtcLifecycle } from './voice-rtc-lifecycle';

describe('声网生命周期', () => {
  it('退出意图可以立即使加入失效而不等待网络请求', async () => {
    const lifecycle = createVoiceRtcLifecycle();
    let finish!: () => void;
    const joining = lifecycle.exclusive(async (current) => {
      await new Promise<void>((resolve) => { finish = resolve; });
      return current();
    });
    await Promise.resolve();
    lifecycle.invalidate();
    finish();
    expect(await joining).toBe(false);
  });
  it('退房立即使进行中的加入失效并先清理旧连接再加入新房', async () => {
    const lifecycle = createVoiceRtcLifecycle();
    const events: string[] = [];
    let completeJoin!: () => void;
    const oldJoin = lifecycle.exclusive(async (current) => {
      events.push('开始旧房');
      await new Promise<void>((resolve) => { completeJoin = resolve; });
      if (!current()) {
        events.push('清理旧房');
        return false;
      }
      events.push('旧房成功');
      return true;
    });
    await Promise.resolve();
    const leave = lifecycle.leave(async () => { events.push('退出'); });
    const nextJoin = lifecycle.exclusive(async () => { events.push('加入新房'); return true; });
    completeJoin();
    expect(await oldJoin).toBe(false);
    await leave;
    expect(await nextJoin).toBe(true);
    expect(events).toEqual(['开始旧房', '清理旧房', '退出', '加入新房']);
  });

  it('退出前排队的旧加入不执行', async () => {
    const lifecycle = createVoiceRtcLifecycle();
    let release!: () => void;
    const events: string[] = [];
    const blocker = lifecycle.exclusive(async () => { await new Promise<void>((resolve) => { release = resolve; }); return true; });
    await Promise.resolve();
    const oldJoin = lifecycle.exclusive(async () => { events.push('旧加入'); return true; });
    const leave = lifecycle.leave(async () => { events.push('退出'); });
    release();
    await blocker;
    expect(await oldJoin).toBe(false);
    await leave;
    expect(events).toEqual(['退出']);
  });

  it('旧会话的续期或切角色排在退房之后时不执行', async () => {
    const lifecycle = createVoiceRtcLifecycle();
    let release!: () => void;
    const events: string[] = [];
    const blocker = lifecycle.exclusive(async () => { await new Promise<void>((resolve) => { release = resolve; }); return true; });
    await Promise.resolve();
    const staleRole = lifecycle.exclusive(async () => { events.push('旧房切角色'); return true; });
    const leave = lifecycle.leave(async () => { events.push('退出'); });
    release();
    await blocker;
    expect(await staleRole).toBe(false);
    await leave;
    expect(events).toEqual(['退出']);
  });

  it('连续两次退房每次都执行清理，后一次不会让前一次被跳过', async () => {
    const lifecycle = createVoiceRtcLifecycle();
    const events: string[] = [];
    const first = lifecycle.leave(async () => { events.push('第一次退出'); });
    const second = lifecycle.leave(async () => { events.push('第二次退出'); });
    await Promise.all([first, second]);
    expect(events).toEqual(['第一次退出', '第二次退出']);
  });
});
