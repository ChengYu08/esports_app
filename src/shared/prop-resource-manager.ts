type Loader = { load: (url: string, signal: AbortSignal) => Promise<string> };

/** 合并相同资源的并发加载，调用方取消不会中断其他调用方。 */
export function createPropResourceManager(loader: Loader) {
  type Job = { task: Promise<string>; consumers: number; cancelled: boolean; completed: boolean; controller: AbortController };
  const pending = new Map<string, Job>();
  const queue: (() => void)[] = [];
  let active = 0;
  const abortError = () => Object.assign(new Error("资源请求已取消"), { name: "AbortError" });
  const drain = () => {
    while (active < 3 && queue.length) {
      queue.shift()?.();
    }
  };
  const run = (url: string, job: Job) => new Promise<string>((resolve, reject) => {
    const start = () => {
      if (job.cancelled) {
        reject(abortError());
        return;
      }
      active += 1;
      Promise.resolve().then(() => loader.load(url, job.controller.signal)).then((value) => {
        job.completed = true;
        resolve(value);
      }, (error) => {
        job.completed = true;
        reject(error);
      }).finally(() => {
        active -= 1;
        drain();
      });
    };
    if (active < 3) {
      start();
    } else {
      queue.push(start);
    }
  });
  return {
    get(url: string, options: { signal?: AbortSignal } = {}): Promise<string> {
      const signal = options.signal;
      if (signal?.aborted) {
        return Promise.reject(abortError());
      }
      let job = pending.get(url);
      if (!job) {
        job = { task: undefined as unknown as Promise<string>, consumers: 0, cancelled: false, completed: false, controller: new AbortController() };
        job.task = run(url, job);
        pending.set(url, job);
        const current = job;
        job.task.finally(() => { if (pending.get(url) === current) { pending.delete(url); } }).catch(() => {});
      }
      const current = job;
      current.consumers += 1;
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = () => {
          if (settled) {
            return false;
          }
          settled = true;
          signal?.removeEventListener("abort", abort);
          current.consumers -= 1;
          if (!current.completed && current.consumers === 0) {
            current.cancelled = true;
            if (pending.get(url) === current) { pending.delete(url); }
            current.controller.abort();
          }
          return true;
        };
        const abort = () => { if (finish()) { reject(abortError()); } };
        signal?.addEventListener("abort", abort, { once: true });
        current.task.then((uri) => { if (finish()) { resolve(uri); } }, (error) => { if (finish()) { reject(error); } });
      });
    },
  };
}
