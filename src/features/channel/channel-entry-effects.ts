import type { ChannelMemberSnapshot } from "./api/channel.api";

export type ChannelEntryEffect = { id: number; animationUrl: string };
let nextEffectId = 0;

/** 按进房事件顺序解析装扮和播放，房间销毁后丢弃所有异步结果。 */
export function createChannelEntryEffects(
  loadMembers: () => Promise<ChannelMemberSnapshot[]>,
  show: (effect: ChannelEntryEffect | null) => void,
) {
  let active = true;
  let current = 0;
  let hasLoaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let processing = false;
  const queue: { userId: string; members: Promise<ChannelMemberSnapshot[] | null> }[] = [];

  function later(callback: () => void, delay: number) {
    timer = setTimeout(callback, delay);
  }

  async function next() {
    if (!active || processing || queue.length === 0) {
      return;
    }
    processing = true;
    const item = queue.shift()!;
    const members = await item.members;
    if (!active) {
      return;
    }
    const effect = Array.isArray(members) ? members.find((member) => member && String(member.userId) === item.userId)?.appearance?.entryEffect : null;
    if (effect?.animationType !== "SVGA" || !effect.animationUrl) {
      processing = false;
      next();
      return;
    }
    current = ++nextEffectId;
    hasLoaded = false;
    show({ id: current, animationUrl: effect.animationUrl });
    // 原生播放器可能既不回调加载成功也不回调失败，不能因此卡住队列。
    later(() => finish(current, false), 10_000);
  }

  function finish(id: number, played: boolean) {
    if (!active || !current || current !== id) {
      return;
    }
    if (timer) {
      clearTimeout(timer);
    }
    current = 0;
    show(null);
    if (played) {
      later(() => { processing = false; next(); }, 1_000);
    } else {
      processing = false;
      next();
    }
  }

  return {
    enqueue(userIds: string[]) {
      const ids = userIds.filter(Boolean);
      if (!ids.length) {
        return;
      }
      // 请求立即发出，避免用户排队时已经离房导致查不到装扮；同一批事件共用快照。
      const members = new Promise<ChannelMemberSnapshot[] | null>((resolve) => {
        const timeout = setTimeout(() => resolve(null), 5_000);
        Promise.resolve().then(loadMembers).then((result) => resolve(result)).catch(() => resolve(null)).finally(() => clearTimeout(timeout));
      });
      ids.forEach((userId) => queue.push({ userId, members }));
      next();
    },
    loaded(id: number) {
      if (!active || current !== id || hasLoaded) {
        return;
      }
      hasLoaded = true;
      if (timer) {
        clearTimeout(timer);
      }
      // 加载成功后等待动画自身结束，不截断较长的动画。
    },
    finished(id: number) { finish(id, true); },
    failed(id: number) { finish(id, false); },
    dispose() {
      active = false;
      if (timer) {
        clearTimeout(timer);
      }
      queue.length = 0;
    },
  };
}
