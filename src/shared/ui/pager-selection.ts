/** 忽略程序切页过程中，较早请求产生的原生回调。 */
export function createPagerSelection() {
  let requestedPage: number | null = null;
  return {
    request(index: number) {
      requestedPage = index;
    },
    beginDrag() {
      requestedPage = null;
    },
    select(index: number) {
      if (requestedPage !== null && requestedPage !== index) {
        return false;
      }
      requestedPage = null;
      return true;
    },
  };
}
