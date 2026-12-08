/** 只允许最新一代异步请求提交结果，避免旧响应覆盖新状态。 */
export function createCircleRequestSequence() {
  let current = 0;

  return {
    begin() {
      current += 1;
      return current;
    },
    cancel() {
      current += 1;
    },
    isCurrent(request: number) {
      return request === current;
    },
  };
}
