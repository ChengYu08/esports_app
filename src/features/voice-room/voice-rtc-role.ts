/** 声网直播场景的用户角色：1 主播（可收可发），2 观众（只收不发） */
export type VoiceRtcRole = 1 | 2;

/** 等待 SDK 确认角色切换的上限；超时交给上层重入频道恢复，协调器内不猜测结果 */
const ROLE_SWITCH_TIMEOUT_MS = 10_000;

type PendingSwitch = {
  target: VoiceRtcRole;
  finish: (success: boolean) => void;
  promise: Promise<boolean>;
};

/**
 * 每次声网连接独立持有一份角色状态。
 * setClientRole 的返回值只代表请求已受理，角色真正生效以 onClientRoleChanged 为准，
 * 失败由 onClientRoleChangeFailed 上报。
 */
export function createVoiceRtcRoleCoordinator(
  initialRole: VoiceRtcRole,
  request: (role: VoiceRtcRole) => number,
  timeoutMs = ROLE_SWITCH_TIMEOUT_MS,
) {
  let currentRole = initialRole;
  let disposed = false;
  let pending: PendingSwitch | null = null;

  function switchTo(target: VoiceRtcRole): Promise<boolean> {
    if (disposed) {
      return Promise.resolve(false);
    }
    if (pending) {
      if (pending.target === target) {
        return pending.promise;
      }
      return Promise.resolve(false);
    }
    if (currentRole === target) {
      return Promise.resolve(true);
    }
    let resolve!: (success: boolean) => void;
    const promise = new Promise<boolean>((done) => {
      resolve = done;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (success: boolean) => {
      if (pending?.finish !== finish) {
        return;
      }
      clearTimeout(timer);
      pending = null;
      resolve(success);
    };
    timer = setTimeout(() => finish(false), timeoutMs);
    pending = { target, finish, promise };
    try {
      if (request(target) !== 0) {
        finish(false);
      }
    } catch {
      finish(false);
    }
    return promise;
  }

  return {
    switchTo,
    /** 当前已确认的角色是否就是 role，供调用方决定是否还需要切换 */
    isCurrent: (role: VoiceRtcRole) => currentRole === role,
    /** SDK 确认角色已变化；迟到的回调只更新角色，不会复活已结束的切换 */
    changed(role: number) {
      if (disposed || (role !== 1 && role !== 2)) {
        return;
      }
      currentRole = role;
      if (pending?.target === role) {
        pending.finish(true);
      }
    },
    /** SDK 报告切换失败，currentRole 为失败后用户实际所在的角色 */
    failed(_reason: number, role: number) {
      if (disposed) {
        return;
      }
      if (role === 1 || role === 2) {
        currentRole = role;
      }
      pending?.finish(false);
    },
    /** 连接释放时调用：结束进行中的等待并拒绝之后的切换 */
    dispose() {
      disposed = true;
      pending?.finish(false);
    },
  };
}
