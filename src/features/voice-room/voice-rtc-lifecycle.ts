/**
 * 声网进出房与连接内操作的串行队列。
 * 每次退出意图都会推进代次：队列里和进行中的旧会话任务在下一次校验时失效，
 * 避免并发 join/leave 触发 -17，也避免旧房的续期、切角色作用于新连接。
 */
export function createVoiceRtcLifecycle() {
  let queue: Promise<unknown> = Promise.resolve();
  let generation = 0;
  // 前一个任务无论成败都继续执行后续任务
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task, task);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  return {
    /** 退出意图发生时立即让旧会话任务失效，不等待队列排空 */
    invalidate: () => {
      generation += 1;
    },
    /**
     * 串行执行一次属于当前会话的操作，task 在每个等待点之后用 isCurrent 自查；
     * 排队期间会话已失效则不再执行。返回 false 表示未执行或已被新会话取代。
     */
    exclusive: <T>(task: (isCurrent: () => boolean) => Promise<T>): Promise<T | false> => {
      const expected = generation;
      const isCurrent = () => generation === expected;
      return enqueue<T | false>(() => (isCurrent() ? task(isCurrent) : Promise.resolve(false)));
    },
    /** 退出：先让旧任务失效，再排队清理连接；清理本身不受后续代次影响，总是执行 */
    leave: (task: () => Promise<void>): Promise<void> => {
      generation += 1;
      return enqueue(task);
    },
  };
}
