/**
 * 频道房语音连接调度（对齐 PC 端 useRtcRecovery 的 schedule 语义）：
 * 首次接入、续期、断线恢复、麦位资格复核共用同一条流程，同一时刻只保留一个任务；
 * 失败按退避重试，意图保留到成功处理；退出、切房、终止状态通过 stop 整体失效。
 */

/** 失败退避时长（毫秒），封顶 30 秒 */
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

export function nextChannelRetryDelayMs(retryIndex: number) {
  return RETRY_DELAYS_MS[Math.min(retryIndex, RETRY_DELAYS_MS.length - 1)];
}

export type ChannelMediaIntent = {
  /** 需要换新凭证：Token 将过期或已过期 */
  renew: boolean;
  /** 需要重新核对麦位资格：上下麦、开闭麦、回到前台 */
  inspect: boolean;
  /**
   * 用户刚确认开麦且服务端已接受：本轮以这次动作为准直接发布。
   * 麦位快照要到下一次提交才反映新的开麦状态，不能等它刷新。
   */
  openMic: boolean;
};

export type ChannelMediaScheduler = ReturnType<typeof createChannelMediaScheduler>;

export function createChannelMediaScheduler(options: {
  /** 执行一次连接流程；抛错表示失败，由调度器安排退避重试 */
  run: (intent: ChannelMediaIntent) => Promise<void>;
}) {
  let stopped = false;
  let task: Promise<void> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryIndex = 0;
  let renew = false;
  let inspect = false;
  let openMic = false;

  function scheduleRetry() {
    if (stopped || retryTimer) {
      return;
    }
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      start();
    }, nextChannelRetryDelayMs(retryIndex));
    retryIndex += 1;
  }

  function start(): Promise<void> {
    if (stopped) {
      return Promise.resolve();
    }
    task = (async () => {
      await runOnce({ renew, inspect, openMic });
      // 执行期间新到达的意图不能丢，也不能越过已安排的失败退避
      while (!stopped && (renew || inspect || openMic)) {
        await runOnce({ renew, inspect, openMic });
      }
    })().then(() => {
      if (!retryTimer) {
        retryIndex = 0;
      }
    }).catch(() => {
      scheduleRetry();
    }).finally(() => {
      task = null;
    });
    return task;
  }

  async function runOnce(intent: ChannelMediaIntent) {
    // 三个意图都在本轮消费；失败时只有续期与复查会保留到重试
    renew = false;
    inspect = false;
    openMic = false;
    try {
      await options.run(intent);
    } catch (error) {
      // 意图保留到成功处理：凭证请求失败后仍需重新准入，不能被“当前连接健康”跳过。
      // 开麦意图不保留：重试时麦位快照已能反映开麦状态，按常规判定即可
      renew = renew || intent.renew;
      inspect = inspect || intent.inspect;
      throw error;
    }
  }

  return {
    /**
     * 请求一次连接流程。background 为 true 表示后台巡检：
     * 退避等待期间不抢占定时器，其它明确事件（续期、前后台切换）立即检查。
     */
    request(intent: Partial<ChannelMediaIntent> = {}, background = false): Promise<void> {
      if (stopped) {
        return Promise.resolve();
      }
      renew = renew || Boolean(intent.renew);
      inspect = inspect || Boolean(intent.inspect);
      openMic = openMic || Boolean(intent.openMic);
      if (task) {
        return task;
      }
      if (retryTimer) {
        if (background) {
          return Promise.resolve();
        }
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      return start();
    },
    /** 退出、切房或终止状态时调用：之后的所有请求都不再生效 */
    stop() {
      stopped = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
    },
    getState: () => ({ running: task !== null, retryScheduled: retryTimer !== undefined, retryIndex }),
  };
}
