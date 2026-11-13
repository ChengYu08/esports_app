/** 定时及连接变化时复核会话，单个监控器不并发发起检查。 */
export function createSessionCheck(check: (token: string) => Promise<unknown>, currentToken: () => string | null) {
  let pending = false;
  return async () => {
    const token = currentToken();
    if (!token || pending) {
      return false;
    }
    pending = true;
    try {
      await check(token);
      return currentToken() === token;
    } catch {
      // 鉴权失败交由网络层按请求 token 清理；暂时断网不等同于登出。
      return false;
    } finally {
      pending = false;
    }
  };
}
