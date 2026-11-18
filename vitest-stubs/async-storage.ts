/** vitest node 环境用的 AsyncStorage 桩：内存实现，避免拉进 react-native 的 Flow 源码 */
const memory = new Map<string, string>();

const AsyncStorage = {
  getItem: async (key: string) => memory.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: async (key: string) => {
    memory.delete(key);
  },
  clear: async () => {
    memory.clear();
  },
};

export default AsyncStorage;
