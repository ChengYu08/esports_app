import path from "node:path";
import { defineConfig, type Plugin } from "vitest/config";

// RN 资源（require 图片/SVG）在 node 测试环境无法解析，统一返回桩模块。
function assetStub(): Plugin {
  return {
    name: "vitest-asset-stub",
    enforce: "pre",
    load(id) {
      if (id.match(/\.(png|jpe?g|gif|webp|svg)$/)) {
        return "export default 1;";
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [assetStub()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@/assets": path.resolve(__dirname, "./assets"),
      "@esports/auth": path.resolve(__dirname, "./packages/auth/src/index.ts"),
      "@esports/sso-sdk": path.resolve(
        __dirname,
        "./packages/sso-sdk/src/index.ts",
      ),
      // RN 原生存储在 node 测试环境拉不进 react-native 源码，统一换内存桩。
      // 单测里 vi.mock("@/core/storage/storage") 的用例不受影响（mock 优先于解析）。
      "@react-native-async-storage/async-storage": path.resolve(
        __dirname,
        "./vitest-stubs/async-storage.ts",
      ),
      "expo-secure-store": path.resolve(
        __dirname,
        "./vitest-stubs/expo-secure-store.ts",
      ),
      "expo-haptics": path.resolve(
        __dirname,
        "./vitest-stubs/expo-haptics.ts",
      ),
      "lottie-react-native": path.resolve(
        __dirname,
        "./vitest-stubs/lottie-react-native.tsx",
      ),
      "react-native-video": path.resolve(
        __dirname,
        "./vitest-stubs/react-native-video.tsx",
      ),
      "react-native-reanimated": path.resolve(
        __dirname,
        "./vitest-stubs/react-native-reanimated.ts",
      ),
    },
  },
  test: {
    environment: "node",
    // *.test.mjs / *.test.cjs 走 node --test，不属于 vitest。
    include: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "app.config.test.ts",
    ],
  },
});
