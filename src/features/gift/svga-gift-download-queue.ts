export type GiftDownloadPriority = "playback" | "selected" | "background";
export type GiftDownloadOptions = {
  priority?: GiftDownloadPriority;
  signal?: AbortSignal;
  maxBytes?: number;
  onBytes?: (bytes: number) => void;
};
type Progress = { bytesWritten: number; totalBytes: number };
type Consumer = GiftDownloadOptions & { cleanup: () => void };
type Job<T> = {
  url: string;
  consumers: Set<Consumer>;
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
  controller?: AbortController;
  preempted?: boolean;
};
const priorities = { playback: 0, selected: 1, background: 2 };
const cancelled = () => new Error("礼物动效下载已取消");

/** 单通道下载；播放和当前选中项抢占后台任务，同 URL 提升优先级且复用正在下载的文件。 */
export function createGiftDownloadQueue<T>(load: (
  url: string, signal: AbortSignal, onProgress: (progress: Progress) => void, background: () => boolean,
) => Promise<T>) {
  const jobs = new Map<string, Job<T>>();
  let running: Job<T> | undefined;
  const priority = (job: Job<T>) => Math.min(...[...job.consumers].map((item) => priorities[item.priority ?? "playback"]));

  function finish(job: Job<T>, error?: Error, value?: T) {
    if (jobs.get(job.url) !== job) {
      return;
    }
    jobs.delete(job.url);
    job.consumers.forEach((item) => item.cleanup());
    if (error) {
      job.reject(error);
    } else {
      job.resolve(value as T);
    }
  }

  function schedule() {
    const next = [...jobs.values()].sort((a, b) => priority(a) - priority(b))[0];
    if (running) {
      if (next && next !== running && priority(next) < priority(running)) {
        running.preempted = true;
        running.controller?.abort();
      }
      return;
    }
    if (!next) {
      return;
    }
    running = next;
    next.preempted = false;
    const controller = new AbortController();
    next.controller = controller;
    let written = 0;
    let failure = cancelled();
    const abort = new Promise<never>((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(failure), { once: true });
    });
    const timer = setTimeout(() => {
      failure = new Error("礼物动效下载超时");
      controller.abort();
    }, 20_000);
    const onProgress = ({ bytesWritten, totalBytes }: Progress) => {
      if (controller.signal.aborted || jobs.get(next.url) !== next) {
        return;
      }
      const delta = Math.max(0, bytesWritten - written);
      written = Math.max(written, bytesWritten);
      next.consumers.forEach((item) => {
        item.onBytes?.(delta);
        if (item.maxBytes !== undefined) {
          item.maxBytes -= delta;
        }
      });
      // 实际播放或主动选中不受后台预算限制；中途被选中时不重新下载。
      if (priority(next) === priorities.background && [...next.consumers].every(
        (item) => Math.max(0, totalBytes - bytesWritten) > (item.maxBytes ?? 0) || (item.maxBytes ?? 0) < 0,
      )) {
        failure = new Error("礼物后台下载超过流量预算");
        controller.abort();
      }
    };
    Promise.race([load(next.url, controller.signal, onProgress, () => priority(next) === priorities.background), abort])
      .then((value) => finish(next, undefined, value))
      .catch((error: Error) => {
        if (!next.preempted || !next.consumers.size) {
          finish(next, error);
        }
      })
      .finally(() => {
        clearTimeout(timer);
        running = undefined;
        schedule();
      });
  }

  function request(url: string, options: GiftDownloadOptions = {}): Promise<T> {
    if (options.signal?.aborted) {
      return Promise.reject(cancelled());
    }
    let job = jobs.get(url);
    if (!job) {
      let resolve!: (value: T) => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
      job = { url, promise, resolve, reject, consumers: new Set() };
      jobs.set(url, job);
    }
    const current = job;
    const release = () => {
      consumer.cleanup();
      current.consumers.delete(consumer);
      if (!current.consumers.size) {
        finish(current, cancelled());
        current.controller?.abort();
      }
      schedule();
    };
    const consumer: Consumer = { ...options, cleanup: () => options.signal?.removeEventListener("abort", release) };
    current.consumers.add(consumer);
    options.signal?.addEventListener("abort", release, { once: true });
    schedule();
    return current.promise;
  }

  return {
    request,
    promote(url: string) {
      const job = jobs.get(url);
      if (job) {
        job.consumers.forEach((item) => { item.priority = "playback"; });
        schedule();
      }
    },
  };
}
