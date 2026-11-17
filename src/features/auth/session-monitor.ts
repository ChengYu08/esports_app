/** 定时、前台恢复及连接变化共用完整检查任务，包括语音释放收尾。 */
export function createSessionCheck(check: (token: string) => Promise<unknown>, currentToken: () => string | null) {
  let pending: { token: string; task: Promise<boolean> } | null = null;
  return () => {
    const token = currentToken();
    if (!token) {
      return Promise.resolve(false);
    }
    if (pending?.token === token) {
      return pending.task;
    }
    const task = Promise.resolve().then(() => {
      if (currentToken() !== token) {
        return false;
      }
      return check(token).then(() => currentToken() === token);
    }).catch(() => {
      // 鉴权失败交由网络层按请求 token 清理；暂时断网不等同于登出。
      return false;
    }).finally(() => {
      if (pending?.task === task) {
        pending = null;
      }
    });
    pending = { token, task };
    return task;
  };
}
