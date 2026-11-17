/** vitest node 环境用的 SecureStore 桩：不落真盘，避免 Expo 原生模块依赖 */
export const SecureStore = {
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
};
