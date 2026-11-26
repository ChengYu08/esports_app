import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVoiceRtcRoleCoordinator } from './voice-rtc-role';

describe('声网角色切换协调', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('目标与当前角色一致时直接成功，不重复请求 SDK', async () => {
    const request = vi.fn(() => 0);
    const role = createVoiceRtcRoleCoordinator(1, request);
    await expect(role.switchTo(1)).resolves.toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it('请求被受理不算完成，只有收到 SDK 角色变化回调才成功', async () => {
    const request = vi.fn(() => 0);
    const role = createVoiceRtcRoleCoordinator(2, request);
    let done: boolean | undefined;
    const switching = role.switchTo(1).then((success) => {
      done = success;
    });
    await Promise.resolve();
    expect(request).toHaveBeenCalledWith(1);
    expect(done).toBeUndefined();
    role.changed(1);
    await switching;
    expect(done).toBe(true);
    expect(role.isCurrent(1)).toBe(true);
  });

  it('SDK 同步拒绝时立即失败，之后迟到的成功回调不会被当成这次切换', async () => {
    const request = vi.fn(() => -5);
    const role = createVoiceRtcRoleCoordinator(2, request);
    await expect(role.switchTo(1)).resolves.toBe(false);
    expect(role.isCurrent(2)).toBe(true);
  });

  it('SDK 回调报告切换失败时返回失败，并采用 SDK 报告的当前角色', async () => {
    const request = vi.fn(() => 0);
    const role = createVoiceRtcRoleCoordinator(2, request);
    const switching = role.switchTo(1);
    role.failed(2, 2);
    await expect(switching).resolves.toBe(false);
    expect(role.isCurrent(2)).toBe(true);
  });

  it('切换超时返回失败，但不会永久禁用后续切换', async () => {
    const request = vi.fn(() => 0);
    const role = createVoiceRtcRoleCoordinator(2, request);
    const first = role.switchTo(1);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(first).resolves.toBe(false);
    const second = role.switchTo(1);
    role.changed(1);
    await expect(second).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('超时后迟到的成功回调仍会记录角色，之后切到该角色无需再请求', async () => {
    const request = vi.fn(() => 0);
    const role = createVoiceRtcRoleCoordinator(2, request);
    const switching = role.switchTo(1);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(switching).resolves.toBe(false);
    role.changed(1);
    await expect(role.switchTo(1)).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('同一目标的并发切换共用一次请求，不同目标不抢占进行中的切换', async () => {
    const request = vi.fn(() => 0);
    const role = createVoiceRtcRoleCoordinator(2, request);
    const first = role.switchTo(1);
    const second = role.switchTo(1);
    await expect(role.switchTo(2)).resolves.toBe(false);
    role.changed(1);
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('释放后不再切换，进行中的等待立即结束并忽略之后的回调', async () => {
    const request = vi.fn(() => 0);
    const role = createVoiceRtcRoleCoordinator(2, request);
    const switching = role.switchTo(1);
    role.dispose();
    await expect(switching).resolves.toBe(false);
    role.changed(1);
    await expect(role.switchTo(1)).resolves.toBe(false);
    expect(role.isCurrent(2)).toBe(true);
  });
});
